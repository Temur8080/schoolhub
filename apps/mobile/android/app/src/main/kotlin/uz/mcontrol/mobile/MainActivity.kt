package uz.mcontrol.mobile

import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import io.flutter.embedding.android.FlutterFragmentActivity

class MainActivity : FlutterFragmentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        // Android 15+ (SDK 35): edge-to-edge is default; enable explicitly for older APIs.
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
    }
}
