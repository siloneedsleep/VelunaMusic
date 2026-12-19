import java.io.File

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "xyz.siloneedsleep.haloisland"
    compileSdk = 35

    defaultConfig {
        applicationId = "xyz.siloneedsleep.haloisland"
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
                rootProject.file("../shared-signing/veluna-dev.keystore")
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
        compose = true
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
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-service:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.savedstate:savedstate-ktx:1.2.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("io.coil-kt:coil-compose:2.7.0")
}
