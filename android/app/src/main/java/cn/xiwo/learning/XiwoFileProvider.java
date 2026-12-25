package cn.xiwo.learning;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;

/**
 * Minimal app-private content provider used only to hand a camera output file
 * to the system camera app and back to WebView's file chooser. Paths are
 * restricted to cache/shared/camera/<single regular filename>.
 */
public final class XiwoFileProvider extends ContentProvider {
    private static final String AUTHORITY_SUFFIX = ".files";
    private static final String CAMERA_PATH = "camera";

    static Uri uriForFile(Context context, File file) {
        return new Uri.Builder()
                .scheme("content")
                .authority(context.getPackageName() + AUTHORITY_SUFFIX)
                .appendPath(CAMERA_PATH)
                .appendPath(file.getName())
                .build();
    }

    private File cameraDirectory() {
        return new File(getContext().getCacheDir(), "shared/camera");
    }

    private File resolve(Uri uri) throws FileNotFoundException {
        if (uri == null) throw new FileNotFoundException("no uri");
        java.util.List<String> segments = uri.getPathSegments();
        if (segments == null || segments.size() != 2 || !CAMERA_PATH.equals(segments.get(0))) {
            throw new FileNotFoundException("unsupported path");
        }
        String name = segments.get(1);
        if (name == null || name.isEmpty() || !name.matches("[A-Za-z0-9._-]+") || name.contains("..")) {
            throw new FileNotFoundException("invalid name");
        }
        File directory = cameraDirectory();
        File candidate = new File(directory, name);
        try {
            String canonicalDirectory = directory.getCanonicalPath();
            if (!candidate.getCanonicalPath().startsWith(canonicalDirectory + File.separator)) {
                throw new FileNotFoundException("path escapes camera directory");
            }
        } catch (IOException exception) {
            throw new FileNotFoundException("cannot resolve path");
        }
        return candidate;
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        try {
            File file = resolve(uri);
            if (!file.isFile()) return null;
            MatrixCursor cursor = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
            cursor.addRow(new Object[]{file.getName(), file.length()});
            return cursor;
        } catch (FileNotFoundException exception) {
            return null;
        }
    }

    @Override
    public String getType(Uri uri) {
        try {
            File file = resolve(uri);
            String lower = file.getName().toLowerCase(java.util.Locale.US);
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
            if (lower.endsWith(".png")) return "image/png";
            return "application/octet-stream";
        } catch (FileNotFoundException exception) {
            return null;
        }
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File file = resolve(uri);
        File directory = file.getParentFile();
        if (directory != null && !directory.isDirectory() && !directory.mkdirs()) {
            throw new FileNotFoundException("cannot create camera directory");
        }
        if ("w".equals(mode) || "rw".equals(mode) || "rwt".equals(mode)) {
            // Camera output files are created from the app only when the chooser is opened.
        } else if (!"r".equals(mode)) {
            throw new FileNotFoundException("unsupported mode");
        }
        try {
            return ParcelFileDescriptor.open(file, ParcelFileDescriptor.parseMode(mode));
        } catch (SecurityException exception) {
            throw new FileNotFoundException("permission denied");
        }
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }
}
