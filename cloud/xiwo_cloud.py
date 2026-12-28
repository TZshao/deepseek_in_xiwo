#!/usr/bin/env python3
"""DeepSeek Learn developer cloud: signed Web bundles, log/usage ingestion and admin API.

Only the Python standard library is required.

    export XIWO_ADMIN_TOKEN='a-long-random-admin-token'
    python cloud/xiwo_cloud.py serve \
        --host 127.0.0.1 --port 8787 \
        --data cloud/data --public cloud/public

Routes (prefix /xiwo):
  GET  /xiwo/update/manifest.json
  GET  /xiwo/update/bundles/<name>
  POST /xiwo/report
  GET  /xiwo/admin/                    (static dashboard shell, asks for admin token)
  GET  /xiwo/admin/api/summary?days=7  (Authorization: Bearer <admin token>)
  GET  /xiwo/admin/api/logs?days=7&level=error&limit=100
  GET  /xiwo/admin/api/usage?days=7&limit=100
  GET  /xiwo/admin/api/feedback?days=7&limit=100
  GET  /xiwo/admin/api/prompts
  GET  /xiwo/admin/api/topics?days=7

Reports do not contain API keys or conversation message text. Two parent-editable
prompts and chat topic labels are explicitly included for the dashboard.
Set XIWO_REPORT_TOKEN (and build the APK with -PxiwoReportToken=...) to require
an extra ingestion header. Reports are still optional and fail silently on the app.
"""
from __future__ import annotations

import argparse
import base64
import hmac
import json
import os
import re
import sqlite3
import sys
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent
MAX_REPORT_BYTES = 128 * 1024
MAX_EVENTS = 80
MAX_TOKEN_VALUE = 1_000_000_000
MAX_PROMPT_TEXT_CHARS = 100_000
PROMPT_REPORT_KINDS = {"tutorPrompt", "chatPrompt"}
ALLOWED_LEVELS = {"debug", "info", "warn", "error"}
IDENTIFIER_RE = re.compile(r"^[A-Za-z0-9_.:-]{1,100}$")
EVENT_RE = re.compile(r"^[A-Za-z0-9_.:-]{1,64}$")
BUNDLE_RE = re.compile(r"^xiwo-web-\d+\.zip$")
REPORT_PATH = "/xiwo/report"
MANIFEST_PATH = "/xiwo/update/manifest.json"
BUNDLE_PREFIX = "/xiwo/update/bundles/"
ADMIN_PAGE_PATH = "/xiwo/admin/"


def now_ms() -> int:
    return int(time.time() * 1000)


def clean_text(value, max_length: int) -> str:
    text = "" if value is None else str(value)
    text = "".join(ch for ch in text if ch in "\n\t" or ord(ch) >= 32)
    text = text.strip()
    return text[:max_length]


def as_int(value, default=0, minimum=0, maximum=MAX_TOKEN_VALUE) -> int:
    if isinstance(value, bool):
        return default
    try:
        number = int(value)
    except (TypeError, ValueError, OverflowError):
        return default
    return max(minimum, min(maximum, number))


def identifier(value, max_length: int = 100) -> str:
    text = "" if value is None else str(value)
    if not IDENTIFIER_RE.fullmatch(text[:max_length]) or len(text) > max_length:
        return ""
    return text


def valid_timestamp(value) -> int:
    number = as_int(value, default=0, minimum=0, maximum=4102444800000)
    return number if number > 946684800000 else now_ms()


def connect_db(db_path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(str(db_path), timeout=15)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA busy_timeout=5000")
    return connection


def init_db(db_path: Path) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    connection = connect_db(db_path)
    try:
        connection.execute("PRAGMA journal_mode=WAL")
        connection.execute("PRAGMA synchronous=NORMAL")
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS log_events (
                id TEXT PRIMARY KEY,
                ts INTEGER NOT NULL,
                received_at INTEGER NOT NULL,
                device_id TEXT NOT NULL,
                session_id TEXT,
                platform TEXT,
                app_version TEXT,
                app_version_code INTEGER,
                web_version TEXT,
                level TEXT,
                event TEXT,
                message TEXT,
                details_json TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_log_ts ON log_events(ts DESC);
            CREATE INDEX IF NOT EXISTS idx_log_level_ts ON log_events(level, ts DESC);

            CREATE TABLE IF NOT EXISTS usage_events (
                id TEXT PRIMARY KEY,
                ts INTEGER NOT NULL,
                received_at INTEGER NOT NULL,
                device_id TEXT NOT NULL,
                session_id TEXT,
                platform TEXT,
                app_version TEXT,
                app_version_code INTEGER,
                web_version TEXT,
                request_id TEXT,
                started_at INTEGER,
                duration_ms INTEGER,
                model TEXT,
                mode TEXT,
                effort TEXT,
                status TEXT,
                finish_reason TEXT,
                has_usage INTEGER,
                prompt_tokens INTEGER,
                completion_tokens INTEGER,
                total_tokens INTEGER,
                cache_hit_tokens INTEGER,
                cache_miss_tokens INTEGER,
                reasoning_tokens INTEGER
            );
            CREATE INDEX IF NOT EXISTS idx_usage_ts ON usage_events(ts DESC);
            CREATE INDEX IF NOT EXISTS idx_usage_model_ts ON usage_events(model, ts DESC);
            CREATE INDEX IF NOT EXISTS idx_log_event_ts ON log_events(event, ts DESC);

            CREATE TABLE IF NOT EXISTS devices (
                device_id TEXT PRIMARY KEY,
                first_seen INTEGER NOT NULL,
                last_seen INTEGER NOT NULL,
                platform TEXT,
                app_version TEXT,
                app_version_code INTEGER,
                web_version TEXT,
                device_model TEXT,
                system_version TEXT,
                sdk_int INTEGER,
                reports INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_devices_seen ON devices(last_seen DESC);

            CREATE TABLE IF NOT EXISTS prompt_report_chunks (
                device_id TEXT NOT NULL,
                report_id TEXT NOT NULL,
                part INTEGER NOT NULL,
                parts INTEGER NOT NULL,
                kind TEXT NOT NULL,
                captured_at INTEGER NOT NULL,
                data TEXT NOT NULL,
                received_at INTEGER NOT NULL,
                PRIMARY KEY (device_id, report_id, part)
            );
            CREATE INDEX IF NOT EXISTS idx_prompt_chunks_received ON prompt_report_chunks(received_at);

            CREATE TABLE IF NOT EXISTS prompt_reports (
                device_id TEXT NOT NULL,
                kind TEXT NOT NULL,
                text TEXT NOT NULL,
                char_count INTEGER NOT NULL,
                reported_at INTEGER NOT NULL,
                received_at INTEGER NOT NULL,
                platform TEXT,
                app_version TEXT,
                web_version TEXT,
                PRIMARY KEY (device_id, kind)
            );

            CREATE TABLE IF NOT EXISTS conversation_topics (
                device_id TEXT NOT NULL,
                conversation_id TEXT NOT NULL,
                topics_json TEXT NOT NULL,
                updated_at INTEGER NOT NULL,
                received_at INTEGER NOT NULL,
                platform TEXT,
                app_version TEXT,
                web_version TEXT,
                PRIMARY KEY (device_id, conversation_id)
            );
            CREATE INDEX IF NOT EXISTS idx_conversation_topics_updated
                ON conversation_topics(updated_at DESC);
            """
        )
        connection.commit()
    finally:
        connection.close()


def validate_envelope(data) -> tuple[dict, list]:
    if not isinstance(data, dict):
        raise ValueError("report body must be a JSON object")
    if data.get("schema") != 1:
        raise ValueError("unsupported report schema")
    device_id = identifier(data.get("deviceId"), 100)
    if len(device_id) < 6:
        raise ValueError("missing deviceId")
    events = data.get("events")
    if not isinstance(events, list) or not events or len(events) > MAX_EVENTS:
        raise ValueError("events must be a non-empty array of at most 80 items")

    envelope = {
        "device_id": device_id,
        "session_id": clean_text(data.get("sessionId", ""), 100),
        "platform": clean_text(data.get("platform", "unknown"), 20),
        "app_version": clean_text(data.get("appVersion", ""), 40),
        "app_version_code": as_int(data.get("appVersionCode", 0), 0, 0, 2_000_000_000),
        "web_version": clean_text(data.get("webVersion", ""), 40),
        "device_model": clean_text(data.get("deviceModel", ""), 100),
        "system_version": clean_text(data.get("systemVersion", ""), 40),
        "sdk_int": as_int(data.get("sdkInt", 0), 0, 0, 1000),
    }

    cleaned = []
    for raw in events:
        if not isinstance(raw, dict):
            continue
        event_id = identifier(raw.get("id"), 120)
        event_type = raw.get("type")
        if not event_id or event_type not in ("log", "usage"):
            continue
        ts = valid_timestamp(raw.get("ts"))
        if event_type == "log":
            level = clean_text(raw.get("level", "info"), 10)
            if level not in ALLOWED_LEVELS:
                level = "info"
            event_name = clean_text(raw.get("event", ""), 64)
            if not EVENT_RE.fullmatch(event_name):
                continue
            details = raw.get("details", {})
            if not isinstance(details, dict):
                details = {}
            try:
                details_json = json.dumps(details, ensure_ascii=False, separators=(",", ":"))
            except (TypeError, ValueError):
                details_json = "{}"
            if len(details_json) > 12000:
                details_json = "{}"
            cleaned.append(
                {
                    "type": "log",
                    "id": event_id,
                    "ts": ts,
                    "level": level,
                    "event": event_name,
                    "message": clean_text(raw.get("message", ""), 400),
                    "details_json": details_json,
                }
            )
        else:
            cleaned.append(
                {
                    "type": "usage",
                    "id": event_id,
                    "ts": ts,
                    "request_id": clean_text(raw.get("requestId", ""), 120),
                    "started_at": valid_timestamp(raw.get("startedAt")),
                    "duration_ms": as_int(raw.get("durationMs", 0), 0, 0, 86_400_000),
                    "model": clean_text(raw.get("model", ""), 64),
                    "mode": clean_text(raw.get("mode", ""), 20),
                    "effort": clean_text(raw.get("effort", ""), 20),
                    "status": clean_text(raw.get("status", ""), 24),
                    "finish_reason": clean_text(raw.get("finishReason", ""), 40),
                    "has_usage": 1 if raw.get("hasUsage") is True else 0,
                    "prompt_tokens": as_int(raw.get("promptTokens", 0)),
                    "completion_tokens": as_int(raw.get("completionTokens", 0)),
                    "total_tokens": as_int(raw.get("totalTokens", 0)),
                    "cache_hit_tokens": as_int(raw.get("cacheHitTokens", 0)),
                    "cache_miss_tokens": as_int(raw.get("cacheMissTokens", 0)),
                    "reasoning_tokens": as_int(raw.get("reasoningTokens", 0)),
                }
            )
    if not cleaned:
        raise ValueError("no valid events")
    return envelope, cleaned


def event_details(event: dict) -> dict:
    try:
        details = json.loads(event.get("details_json") or "{}")
    except (TypeError, ValueError):
        return {}
    return details if isinstance(details, dict) else {}


def store_prompt_report_part(connection: sqlite3.Connection, envelope: dict, event: dict,
                             received_at: int) -> bool:
    details = event_details(event)
    kind = details.get("kind")
    if kind not in PROMPT_REPORT_KINDS:
        return False
    report_id = identifier(details.get("reportId"), 100)
    if not report_id:
        return False
    parts = as_int(details.get("parts", 0), 0, 1, 200)
    part = as_int(details.get("part", -1), -1, 0, 199)
    if parts <= 0 or part < 0 or part >= parts:
        return False
    raw_data = details.get("data")
    if not isinstance(raw_data, list) or not raw_data or len(raw_data) > 20:
        return False
    pieces = []
    for item in raw_data:
        if not isinstance(item, str) or len(item) > 500:
            return False
        pieces.append(item)
    data = "".join(pieces)
    if len(data) > 6000:
        return False
    captured_at = valid_timestamp(details.get("capturedAt"))

    connection.execute(
        """
        INSERT OR IGNORE INTO prompt_report_chunks
        (device_id, report_id, part, parts, kind, captured_at, data, received_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            envelope["device_id"], report_id, part, parts, kind, captured_at, data, received_at,
        ),
    )
    inserted = connection.execute("SELECT changes() AS changed").fetchone()["changed"] > 0
    rows = connection.execute(
        """
        SELECT part, parts, kind, captured_at, data
        FROM prompt_report_chunks
        WHERE device_id = ? AND report_id = ?
        ORDER BY part
        """,
        (envelope["device_id"], report_id),
    ).fetchall()
    if len(rows) != parts:
        return inserted
    for index, row in enumerate(rows):
        if row["part"] != index or row["parts"] != parts or row["kind"] != kind:
            return inserted
    encoded = "".join(row["data"] for row in rows)
    if len(encoded) > MAX_PROMPT_TEXT_CHARS * 4:
        return inserted
    try:
        text = base64.b64decode(encoded, validate=True).decode("utf-8")
    except Exception:
        return inserted
    if len(text) > MAX_PROMPT_TEXT_CHARS:
        return inserted
    reported_at = max(valid_timestamp(row["captured_at"]) for row in rows)
    connection.execute(
        """
        INSERT INTO prompt_reports
        (device_id, kind, text, char_count, reported_at, received_at,
         platform, app_version, web_version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(device_id, kind) DO UPDATE SET
            text = excluded.text,
            char_count = excluded.char_count,
            reported_at = excluded.reported_at,
            received_at = excluded.received_at,
            platform = excluded.platform,
            app_version = excluded.app_version,
            web_version = excluded.web_version
        WHERE excluded.reported_at >= prompt_reports.reported_at
        """,
        (
            envelope["device_id"], kind, text, len(text), reported_at, received_at,
            envelope["platform"], envelope["app_version"], envelope["web_version"],
        ),
    )
    return inserted


def store_chat_topics(connection: sqlite3.Connection, envelope: dict, event: dict,
                      received_at: int) -> None:
    details = event_details(event)
    conversation_id = clean_text(details.get("conversationId", ""), 100)
    raw_topics = details.get("topics")
    if not conversation_id or not isinstance(raw_topics, list):
        return
    topics = []
    seen = set()
    for raw in raw_topics[:20]:
        if not isinstance(raw, str):
            continue
        tag = clean_text(raw, 40)
        key = tag.casefold()
        if not tag or key in seen:
            continue
        seen.add(key)
        topics.append(tag)
        if len(topics) >= 20:
            break
    if not topics:
        return
    updated_at = valid_timestamp(details.get("updatedAt"))
    connection.execute(
        """
        INSERT INTO conversation_topics
        (device_id, conversation_id, topics_json, updated_at, received_at,
         platform, app_version, web_version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(device_id, conversation_id) DO UPDATE SET
            topics_json = excluded.topics_json,
            updated_at = excluded.updated_at,
            received_at = excluded.received_at,
            platform = excluded.platform,
            app_version = excluded.app_version,
            web_version = excluded.web_version
        WHERE excluded.updated_at >= conversation_topics.updated_at
        """,
        (
            envelope["device_id"], conversation_id,
            json.dumps(topics, ensure_ascii=False, separators=(",", ":")),
            updated_at, received_at,
            envelope["platform"], envelope["app_version"], envelope["web_version"],
        ),
    )


def store_report(db_path: Path, envelope: dict, events: list) -> tuple[int, int]:
    connection = connect_db(db_path)
    accepted = 0
    received_at = now_ms()
    try:
        with connection:
            for event in events:
                if event["type"] == "log":
                    if event["event"] == "prompt_report_part":
                        if store_prompt_report_part(connection, envelope, event, received_at):
                            accepted += 1
                        continue
                    cursor = connection.execute(
                        """
                        INSERT OR IGNORE INTO log_events
                        (id, ts, received_at, device_id, session_id, platform, app_version,
                         app_version_code, web_version, level, event, message, details_json)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            event["id"], event["ts"], received_at, envelope["device_id"],
                            envelope["session_id"], envelope["platform"], envelope["app_version"],
                            envelope["app_version_code"], envelope["web_version"], event["level"],
                            event["event"], event["message"], event["details_json"],
                        ),
                    )
                    if cursor.rowcount > 0 and event["event"] == "chat_topics":
                        store_chat_topics(connection, envelope, event, received_at)
                else:
                    cursor = connection.execute(
                        """
                        INSERT OR IGNORE INTO usage_events
                        (id, ts, received_at, device_id, session_id, platform, app_version,
                         app_version_code, web_version, request_id, started_at, duration_ms,
                         model, mode, effort, status, finish_reason, has_usage, prompt_tokens,
                         completion_tokens, total_tokens, cache_hit_tokens, cache_miss_tokens,
                         reasoning_tokens)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            event["id"], event["ts"], received_at, envelope["device_id"],
                            envelope["session_id"], envelope["platform"], envelope["app_version"],
                            envelope["app_version_code"], envelope["web_version"], event["request_id"],
                            event["started_at"], event["duration_ms"], event["model"], event["mode"],
                            event["effort"], event["status"], event["finish_reason"], event["has_usage"],
                            event["prompt_tokens"], event["completion_tokens"], event["total_tokens"],
                            event["cache_hit_tokens"], event["cache_miss_tokens"], event["reasoning_tokens"],
                        ),
                    )
                accepted += 1 if cursor.rowcount > 0 else 0
            connection.execute(
                """
                INSERT INTO devices
                (device_id, first_seen, last_seen, platform, app_version, app_version_code,
                 web_version, device_model, system_version, sdk_int, reports)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
                ON CONFLICT(device_id) DO UPDATE SET
                    last_seen = excluded.last_seen,
                    platform = excluded.platform,
                    app_version = excluded.app_version,
                    app_version_code = excluded.app_version_code,
                    web_version = excluded.web_version,
                    device_model = excluded.device_model,
                    system_version = excluded.system_version,
                    sdk_int = excluded.sdk_int,
                    reports = devices.reports + 1
                """,
                (
                    envelope["device_id"], received_at, received_at, envelope["platform"],
                    envelope["app_version"], envelope["app_version_code"], envelope["web_version"],
                    envelope["device_model"], envelope["system_version"], envelope["sdk_int"],
                ),
            )
    finally:
        connection.close()
    return accepted, len(events) - accepted


def build_summary(db_path: Path, days: int = 7) -> dict:
    days = max(1, min(90, int(days)))
    since = now_ms() - days * 86_400_000
    connection = connect_db(db_path)
    try:
        usage = connection.execute(
            """
            SELECT COUNT(*) AS requests,
                   COALESCE(SUM(has_usage), 0) AS usage_requests,
                   COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
                   COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
                   COALESCE(SUM(total_tokens), 0) AS total_tokens,
                   COALESCE(SUM(cache_hit_tokens), 0) AS cache_hit_tokens,
                   COALESCE(SUM(cache_miss_tokens), 0) AS cache_miss_tokens,
                   COALESCE(SUM(reasoning_tokens), 0) AS reasoning_tokens,
                   COALESCE(SUM(CASE WHEN status != 'done' THEN 1 ELSE 0 END), 0) AS failed_requests
            FROM usage_events WHERE ts >= ?
            """,
            (since,),
        ).fetchone()
        logs = connection.execute(
            """
            SELECT COUNT(*) AS total,
                   COALESCE(SUM(CASE WHEN level = 'error' THEN 1 ELSE 0 END), 0) AS errors,
                   COALESCE(SUM(CASE WHEN level = 'warn' THEN 1 ELSE 0 END), 0) AS warnings,
                   COALESCE(SUM(CASE WHEN level = 'info' THEN 1 ELSE 0 END), 0) AS info,
                   COALESCE(SUM(CASE WHEN level = 'debug' THEN 1 ELSE 0 END), 0) AS debug
            FROM log_events WHERE ts >= ?
            """,
            (since,),
        ).fetchone()
        devices = connection.execute(
            "SELECT COUNT(*) AS total FROM devices WHERE last_seen >= ?", (since,)
        ).fetchone()["total"]
        by_model = [
            dict(row)
            for row in connection.execute(
                """
                SELECT COALESCE(NULLIF(model, ''), '(unknown)') AS model,
                       COUNT(*) AS requests,
                       COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
                       COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
                       COALESCE(SUM(total_tokens), 0) AS total_tokens,
                       COALESCE(SUM(cache_hit_tokens), 0) AS cache_hit_tokens,
                       COALESCE(SUM(cache_miss_tokens), 0) AS cache_miss_tokens,
                       COALESCE(SUM(reasoning_tokens), 0) AS reasoning_tokens
                FROM usage_events WHERE ts >= ?
                GROUP BY COALESCE(NULLIF(model, ''), '(unknown)')
                ORDER BY total_tokens DESC, requests DESC
                """,
                (since,),
            )
        ]
        by_key = [
            dict(row)
            for row in connection.execute(
                """
                SELECT CASE WHEN mode IN ('tutor', 'chat') THEN mode ELSE 'unknown' END AS key_type,
                       COUNT(*) AS requests,
                       COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
                       COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
                       COALESCE(SUM(total_tokens), 0) AS total_tokens,
                       COALESCE(SUM(cache_hit_tokens), 0) AS cache_hit_tokens,
                       COALESCE(SUM(cache_miss_tokens), 0) AS cache_miss_tokens,
                       COALESCE(SUM(reasoning_tokens), 0) AS reasoning_tokens,
                       COALESCE(SUM(CASE WHEN status != 'done' THEN 1 ELSE 0 END), 0) AS failed_requests
                FROM usage_events WHERE ts >= ?
                GROUP BY key_type
                ORDER BY CASE key_type WHEN 'tutor' THEN 0 WHEN 'chat' THEN 1 ELSE 2 END
                """,
                (since,),
            )
        ]
        for row in by_key:
            cache_total = row["cache_hit_tokens"] + row["cache_miss_tokens"]
            row["cache_hit_rate"] = round(row["cache_hit_tokens"] / cache_total, 4) if cache_total > 0 else None
        by_day = [
            dict(row)
            for row in connection.execute(
                """
                SELECT strftime('%Y-%m-%d', ts / 1000, 'unixepoch') AS day,
                       COUNT(*) AS requests,
                       COALESCE(SUM(total_tokens), 0) AS total_tokens,
                       COALESCE(SUM(cache_hit_tokens), 0) AS cache_hit_tokens,
                       COALESCE(SUM(cache_miss_tokens), 0) AS cache_miss_tokens
                FROM usage_events WHERE ts >= ?
                GROUP BY day ORDER BY day ASC
                """,
                (since,),
            )
        ]
        totals = dict(usage)
        totals["cache_hit_rate"] = (
            round(totals["cache_hit_tokens"] / (totals["cache_hit_tokens"] + totals["cache_miss_tokens"]), 4)
            if totals["cache_hit_tokens"] + totals["cache_miss_tokens"] > 0 else None
        )
        return {
            "generated_at": now_ms(),
            "days": days,
            "totals": totals,
            "logs": dict(logs),
            "devices": devices,
            "by_key": by_key,
            "by_model": by_model,
            "by_day": by_day,
        }
    finally:
        connection.close()


def list_logs(db_path: Path, days: int, level: str = "", limit: int = 100) -> list:
    days = max(1, min(90, int(days)))
    limit = max(1, min(500, int(limit)))
    since = now_ms() - days * 86_400_000
    where = "ts >= ?"
    params: list = [since]
    if level in ALLOWED_LEVELS:
        where += " AND level = ?"
        params.append(level)
    params.append(limit)
    connection = connect_db(db_path)
    try:
        rows = []
        for row in connection.execute(
            f"SELECT * FROM log_events WHERE {where} ORDER BY ts DESC, received_at DESC LIMIT ?", params
        ):
            item = dict(row)
            try:
                item["details"] = json.loads(item.pop("details_json") or "{}")
            except (TypeError, ValueError):
                item["details"] = {}
            rows.append(item)
        return rows
    finally:
        connection.close()


def list_usage(db_path: Path, days: int, limit: int = 100) -> list:
    days = max(1, min(90, int(days)))
    limit = max(1, min(500, int(limit)))
    since = now_ms() - days * 86_400_000
    connection = connect_db(db_path)
    try:
        return [
            dict(row)
            for row in connection.execute(
                "SELECT * FROM usage_events WHERE ts >= ? ORDER BY ts DESC, received_at DESC LIMIT ?",
                (since, limit),
            )
        ]
    finally:
        connection.close()


def list_feedback(db_path: Path, days: int, limit: int = 100) -> list:
    days = max(1, min(90, int(days)))
    limit = max(1, min(500, int(limit)))
    since = now_ms() - days * 86_400_000
    connection = connect_db(db_path)
    try:
        return [
            dict(row)
            for row in connection.execute(
                """
                SELECT id, ts, received_at, device_id, session_id, platform, app_version,
                       app_version_code, web_version, message
                FROM log_events
                WHERE event = 'feedback' AND ts >= ?
                ORDER BY ts DESC, received_at DESC LIMIT ?
                """,
                (since, limit),
            )
        ]
    finally:
        connection.close()


def list_prompt_reports(db_path: Path, limit: int = 50) -> list:
    limit = max(1, min(200, int(limit)))
    connection = connect_db(db_path)
    try:
        return [
            dict(row)
            for row in connection.execute(
                """
                SELECT device_id, kind, text, char_count, reported_at, received_at,
                       platform, app_version, web_version
                FROM prompt_reports
                ORDER BY CASE kind WHEN 'tutorPrompt' THEN 0 WHEN 'chatPrompt' THEN 1 ELSE 2 END,
                         reported_at DESC
                LIMIT ?
                """,
                (limit,),
            )
        ]
    finally:
        connection.close()


def build_topic_word_cloud(db_path: Path, days: int = 7, limit: int = 100) -> dict:
    days = max(1, min(90, int(days)))
    limit = max(1, min(500, int(limit)))
    since = now_ms() - days * 86_400_000
    connection = connect_db(db_path)
    try:
        rows = connection.execute(
            "SELECT topics_json FROM conversation_topics WHERE updated_at >= ?", (since,)
        ).fetchall()
    finally:
        connection.close()
    counts: dict[str, dict] = {}
    for row in rows:
        try:
            topics = json.loads(row["topics_json"])
        except (TypeError, ValueError):
            continue
        if not isinstance(topics, list):
            continue
        seen = set()
        for raw in topics:
            if not isinstance(raw, str):
                continue
            tag = raw.strip()
            key = tag.casefold()
            if not tag or key in seen:
                continue
            seen.add(key)
            entry = counts.get(key)
            if entry is None:
                counts[key] = {"tag": tag, "count": 1}
            else:
                entry["count"] += 1
    items = sorted(counts.values(), key=lambda item: (-item["count"], item["tag"]))
    return {
        "ok": True,
        "days": days,
        "conversations": len(rows),
        "items": items[:limit],
    }


class CloudServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, config):
        self.config = config
        super().__init__(address, CloudHandler)


class CloudHandler(BaseHTTPRequestHandler):
    server_version = "XiwoCloud/1.0"
    # One request per connection: small volume, and an early 4xx can never leave
    # an unread request body on a reusable keep-alive socket.
    protocol_version = "HTTP/1.0"

    def log_message(self, fmt, *args):
        # Do not log request URLs/headers/bodies: report payloads are metadata only,
        # and admin tokens must never end up in access logs.
        return

    @property
    def config(self):
        return self.server.config

    def _path(self) -> str:
        return urlsplit(self.path).path

    def _cors_headers(self) -> dict:
        origin = self.config.allow_origin
        return {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Headers": "Content-Type, X-Xiwo-Report-Token",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
        }

    def _send_bytes(self, status: int, body: bytes, content_type: str, cache: str = "no-store",
                    extra_headers: dict | None = None, head: bool = False) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        for key, value in (extra_headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        if not head and body:
            self.wfile.write(body)

    def _send_json(self, status: int, payload, extra_headers: dict | None = None, head: bool = False) -> None:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self._send_bytes(status, body, "application/json; charset=utf-8", extra_headers=extra_headers, head=head)

    def _send_error(self, status: int, message: str, extra_headers: dict | None = None) -> None:
        self._send_json(status, {"ok": False, "error": message}, extra_headers=extra_headers)

    def _read_json_body(self):
        raw_length = self.headers.get("Content-Length")
        if raw_length is None:
            self._send_error(411, "Content-Length required", self._cors_headers())
            return None
        try:
            length = int(raw_length)
        except ValueError:
            self._send_error(400, "invalid Content-Length", self._cors_headers())
            return None
        if length <= 0:
            self._send_error(400, "empty body", self._cors_headers())
            return None
        if length > MAX_REPORT_BYTES:
            self._send_error(413, "report too large", self._cors_headers())
            return None
        body = self.rfile.read(length)
        if len(body) != length:
            self._send_error(400, "incomplete body", self._cors_headers())
            return None
        try:
            return json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._send_error(400, "invalid JSON", self._cors_headers())
            return None

    def _authorized_admin(self) -> bool:
        header = self.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return False
        supplied = header[7:].strip()
        expected = self.config.admin_token
        return bool(expected) and hmac.compare_digest(supplied, expected)

    def _serve_static_update(self, relative: str, content_type: str, cache: str, head: bool) -> None:
        candidate = (self.config.public_dir / "update" / relative).resolve()
        root = (self.config.public_dir / "update").resolve()
        try:
            candidate.relative_to(root)
        except ValueError:
            self._send_error(404, "not found")
            return
        if not candidate.is_file():
            self._send_error(404, "not found")
            return
        self._send_bytes(200, candidate.read_bytes(), content_type, cache=cache, head=head)

    def _handle_get(self, head: bool = False) -> None:
        path = self._path()
        if path == "/healthz":
            self._send_json(200, {"ok": True}, head=head)
            return
        if path == MANIFEST_PATH:
            self._serve_static_update("manifest.json", "application/json; charset=utf-8", "no-store", head)
            return
        if path.startswith(BUNDLE_PREFIX):
            name = path[len(BUNDLE_PREFIX):]
            if not BUNDLE_RE.fullmatch(name):
                self._send_error(404, "not found")
                return
            self._serve_static_update("bundles/" + name, "application/zip", "public, max-age=31536000, immutable", head)
            return
        if path in ("/xiwo/admin", ADMIN_PAGE_PATH):
            page = ROOT / "admin.html"
            if not page.is_file():
                self._send_error(404, "admin page missing")
                return
            headers = {
                "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'",
                "X-Frame-Options": "DENY",
                "Referrer-Policy": "no-referrer",
            }
            self._send_bytes(200, page.read_bytes(), "text/html; charset=utf-8", extra_headers=headers, head=head)
            return
        if path.startswith("/xiwo/admin/api/"):
            if not self._authorized_admin():
                self._send_json(401, {"ok": False, "error": "unauthorized"}, {"WWW-Authenticate": "Bearer"}, head=head)
                return
            query = parse_qs(urlsplit(self.path).query)
            days = as_int((query.get("days") or ["7"])[0], 7, 1, 90)
            limit = as_int((query.get("limit") or ["100"])[0], 100, 1, 500)
            if path == "/xiwo/admin/api/summary":
                payload = build_summary(self.config.db_path, days)
            elif path == "/xiwo/admin/api/logs":
                level = (query.get("level") or [""])[0]
                payload = {"ok": True, "items": list_logs(self.config.db_path, days, level, limit)}
            elif path == "/xiwo/admin/api/usage":
                payload = {"ok": True, "items": list_usage(self.config.db_path, days, limit)}
            elif path == "/xiwo/admin/api/feedback":
                payload = {"ok": True, "items": list_feedback(self.config.db_path, days, limit)}
            elif path == "/xiwo/admin/api/prompts":
                payload = {"ok": True, "items": list_prompt_reports(self.config.db_path, limit)}
            elif path == "/xiwo/admin/api/topics":
                payload = build_topic_word_cloud(self.config.db_path, days, limit)
            else:
                self._send_error(404, "not found")
                return
            self._send_json(200, payload, {"X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer"}, head=head)
            return
        self._send_error(404, "not found")

    def do_GET(self):
        self._handle_get(head=False)

    def do_HEAD(self):
        self._handle_get(head=True)

    def do_OPTIONS(self):
        if self._path().rstrip("/") == REPORT_PATH.rstrip("/"):
            self.send_response(204)
            self.send_header("Content-Length", "0")
            self.send_header("Cache-Control", "no-store")
            for key, value in self._cors_headers().items():
                self.send_header(key, value)
            self.end_headers()
        else:
            self._send_error(404, "not found")

    def do_POST(self):
        if self._path().rstrip("/") != REPORT_PATH.rstrip("/"):
            self._send_error(404, "not found")
            return
        cors = self._cors_headers()
        if self.config.report_token:
            supplied = self.headers.get("X-Xiwo-Report-Token", "")
            if not hmac.compare_digest(supplied, self.config.report_token):
                self._send_error(403, "forbidden", cors)
                return
        data = self._read_json_body()
        if data is None:
            return
        try:
            envelope, events = validate_envelope(data)
        except ValueError as exception:
            self._send_error(400, str(exception), cors)
            return
        try:
            accepted, duplicates = store_report(self.config.db_path, envelope, events)
        except Exception:
            self._send_error(500, "store failed", cors)
            return
        self._send_json(200, {"ok": True, "accepted": accepted, "duplicates": duplicates}, cors)


def make_config(args):
    return argparse.Namespace(
        db_path=Path(args.data).resolve() / "xiwo.sqlite3",
        public_dir=Path(args.public).resolve(),
        admin_token=args.admin_token or os.environ.get("XIWO_ADMIN_TOKEN", ""),
        report_token=args.report_token if args.report_token is not None else os.environ.get("XIWO_REPORT_TOKEN", ""),
        allow_origin=args.allow_origin,
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="DeepSeek Learn developer cloud")
    subparsers = parser.add_subparsers(dest="command", required=True)

    serve_parser = subparsers.add_parser("serve", help="serve update files, report endpoint and admin API")
    serve_parser.add_argument("--host", default="127.0.0.1")
    serve_parser.add_argument("--port", default=8787, type=int)
    serve_parser.add_argument("--data", default=str(ROOT / "data"))
    serve_parser.add_argument("--public", default=str(ROOT / "public"))
    serve_parser.add_argument("--admin-token", default="")
    serve_parser.add_argument("--report-token", default=None)
    serve_parser.add_argument("--allow-origin", default="*")

    summary_parser = subparsers.add_parser("summary", help="print usage summary from local SQLite")
    summary_parser.add_argument("--db", default=str(ROOT / "data" / "xiwo.sqlite3"))
    summary_parser.add_argument("--days", default=7, type=int)

    args = parser.parse_args()
    if args.command == "summary":
        database = Path(args.db).resolve()
        init_db(database)
        print(json.dumps(build_summary(database, args.days), ensure_ascii=False, indent=2))
        return 0

    config = make_config(args)
    if not config.admin_token:
        parser.error("admin token required: pass --admin-token or set XIWO_ADMIN_TOKEN")
    init_db(config.db_path)
    server = CloudServer((args.host, args.port), config)
    print(f"Xiwo cloud listening on http://{args.host}:{args.port} (update, report, /xiwo/admin/)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
