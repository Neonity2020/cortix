package com.cortix.android

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.viewmodel.compose.viewModel
import com.cortix.android.data.CortixDatabaseHelper
import com.cortix.android.data.CortixRepository
import com.cortix.android.data.SettingsRepository
import com.cortix.android.ui.CortixApp
import com.cortix.android.ui.CortixViewModel
import com.cortix.android.ui.CortixViewModelFactory
import com.cortix.android.ui.theme.CortixTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val dbHelper = CortixDatabaseHelper(applicationContext)
        val repository = CortixRepository(dbHelper)
        val settingsRepository = SettingsRepository(applicationContext)

        setContent {
            val viewModel: CortixViewModel = viewModel(
                factory = CortixViewModelFactory(repository, settingsRepository),
            )
            CortixTheme {
                CortixApp(viewModel = viewModel)
            }
        }
    }
}
