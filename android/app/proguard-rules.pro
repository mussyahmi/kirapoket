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

# Glance updates widgets through WorkManager, whose Room database is found
# by its generated class name (WorkDatabase_Impl) at runtime. R8 stripped its
# constructor and the app crashed at launch in the release build. Keep every
# Room database's generated implementation and its no-argument constructor.
-keep class * extends androidx.room.RoomDatabase { <init>(); }
# The same for the classes WorkManager builds by name: its input mergers
# (no-argument) and every worker (Context, WorkerParameters), Glance's own
# session worker among them. Without these the widget sat on its spinner.
-keep class * extends androidx.work.InputMerger { <init>(); }
-keep class * extends androidx.work.ListenableWorker {
  <init>(android.content.Context, androidx.work.WorkerParameters);
}
