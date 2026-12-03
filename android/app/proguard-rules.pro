# Release shrinking rules. Most libraries here ship their own consumer rules;
# these are only the gaps.

# Credential Manager finds its Play Services provider by class name at
# runtime, so R8 sees nothing using it. Google's documented rule:
# https://developer.android.com/identity/sign-in/credential-manager#proguard
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** {
  *;
}

# Stack traces in Play's crash reports stay readable with the mapping file
# R8 writes, but only if line numbers survive.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
