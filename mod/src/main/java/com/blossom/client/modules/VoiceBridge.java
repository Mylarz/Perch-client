package com.blossom.client.modules;

import de.maxhenkel.voicechat.api.VoicechatPlugin;
import de.maxhenkel.voicechat.api.VoicechatClientApi;
import de.maxhenkel.voicechat.api.events.ClientVoicechatInitializationEvent;
import de.maxhenkel.voicechat.api.events.EventRegistration;
import com.blossom.client.HudSources;
import net.minecraft.client.Minecraft;

/** Loaded exclusively by Simple Voice Chat. No audio capture, playback or logging. */
public final class VoiceBridge implements VoicechatPlugin {
    private static volatile VoicechatClientApi voice;
    @Override public String getPluginId() { return "perch_hud"; }
    @Override public void registerEvents(EventRegistration registration) {
        registration.registerEvent(ClientVoicechatInitializationEvent.class, event -> {
            voice = event.getVoicechat();
        });
        HudSources.register(172, () -> voice==null || voice.isDisconnected() ? "Voice offline" :
            voice.isDisabled() ? "Voice disabled" : "Voice connected");
        HudSources.register(173, () -> voice==null || voice.isDisconnected() ? null :
            voice.isMuted() ? "Mic muted" : voice.isTalking() ? "Speaking" : "Mic idle");
        HudSources.register(174, VoiceBridge::speakers);
    }
    private static String speakers() {
        var client=Minecraft.getInstance();
        if (voice==null || voice.isDisconnected() || client.level==null) return null;
        var names=new java.util.StringJoiner(", ");
        for (var player:client.level.players()) {
            if (voice.isTalking(player.getUUID())) names.add(player.getName().getString());
            if (names.length()>44) break;
        }
        return names.length()==0?null:names.toString();
    }
}
