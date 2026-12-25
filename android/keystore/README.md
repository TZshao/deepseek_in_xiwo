# Android APK signing (local only)

`keystore.properties` and `xiwo-release.p12` are local-only and git-ignored.
They sign `cn.xiwo.learning` release APKs. Back them up privately: losing this
keystore means future APKs cannot update an installed build in place.

Create a replacement (only if you do not have the original) with:

```powershell
keytool -genkeypair -keystore xiwo-release.p12 -storetype PKCS12 `
  -alias xiwo-release -keyalg RSA -keysize 3072 -validity 10000 `
  -dname "CN=Xiwo Learning, OU=Local, O=Xiwo, L=Local, ST=Local, C=CN"
```

Then write `keystore.properties` with `storeFile=keystore/xiwo-release.p12`,
`storePassword=…`, `keyAlias=xiwo-release`, `keyPassword=…`.
Without these files `assembleRelease` still builds an unsigned APK.
