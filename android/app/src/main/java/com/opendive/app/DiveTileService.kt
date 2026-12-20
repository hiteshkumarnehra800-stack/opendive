package com.opendive.app

import android.content.Intent
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/**
 * Quick Settings tile (v1.0, Freedive-inspired "Ask Pip" tile): one tap
 * from the shade opens OpenDive — then tap the pearl or 🎤 to command it
 * hands-free style. Tile glows active while a task is running.
 */
class DiveTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        val t = qsTile ?: return
        t.state = if (AgentBus.running) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        t.label = "OpenDive"
        t.updateTile()
    }

    @Suppress("DEPRECATION")
    override fun onClick() {
        super.onClick()
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        startActivityAndCollapse(intent)
    }
}
