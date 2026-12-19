import java.io.File

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "xyz.siloneedsleep.velunamusic"
    compileSdk = 35

    defaultConfig {
        applicationId = "xyz.siloneedsleep.velunamusic"
        minSdk = 28
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        create("velunaShared") {
            val envPath = System.getenv("VELUNA_KEYSTORE_PATH")
            val sharedFile = if (!envPath.isNullOrBlank()) {
                File(envPath)
            } else {
                rootProject.file("../../../../shared-signing/veluna-dev.keystore")
            }
            if (sharedFile.exists()) {
                storeFile = sharedFile
                storePassword = System.getenv("VELUNA_KEYSTORE_PASSWORD") ?: "veluna-dev-2026"
                keyAlias = System.getenv("VELUNA_KEY_ALIAS") ?: "veluna"
                keyPassword = System.getenv("VELUNA_KEY_PASSWORD") ?: "veluna-dev-2026"
                storeType = "PKCS12"
            }
        }
    }

    buildTypes {
        debug {
            val sharedSigning = signingConfigs.getByName("velunaShared")
            if (sharedSigning.storeFile != null && sharedSigning.storeFile!!.exists()) {
                signingConfig = sharedSigning
            }
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            val sharedSigning = signingConfigs.getByName("velunaShared")
            if (sharedSigning.storeFile != null && sharedSigning.storeFile!!.exists()) {
                signingConfig = sharedSigning
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    buildFeatures {
        aidl = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.lifecycle:lifecycle-process:2.8.7")
    implementation("androidx.media3:media3-exoplayer:1.5.1")
    implementation("androidx.media3:media3-session:1.5.1")
    implementation("androidx.media3:media3-common:1.5.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
}
