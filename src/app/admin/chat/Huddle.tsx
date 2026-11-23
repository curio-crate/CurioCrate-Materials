"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Participant, Room, Track } from "livekit-client";
import { Icon } from "@/components/ui/Icon";
import { api } from "./client";

// Huddles: voice, video and screen share in a conversation over LiveKit. The token comes from our server (members
// only); the media goes straight between the browser and LiveKit. livekit-client is loaded only when someone joins.

type Tile = { id: string; name: string; local: boolean; speaking: boolean; muted: boolean; video: Track | null; screen: Track | null };

function VideoTile({ t }: { t: Tile }) {
  const ref = useRef<HTMLVideoElement>(null);
  const track = t.screen ?? t.video;
  useEffect(() => {
    const el = ref.current;
    if (!el || !track) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);
  return (
    <div className={`st-huddleTile ${t.speaking ? "st-huddleSpeaking" : ""}`}>
      {track ? <video ref={ref} autoPlay playsInline muted={t.local} /> : <span className="st-huddleInitial">{t.name.charAt(0).toUpperCase()}</span>}
      <span className="st-huddleName">
        {t.muted && <span aria-label="muted">🔇 </span>}
        {t.local ? `${t.name} (you)` : t.name}
        {t.screen ? " · sharing screen" : ""}
      </span>
    </div>
  );
}

export function HuddleButton({ channel, participants, names, onJoined }: { channel: string; participants: string[]; names: (id: string) => string; onJoined: (j: { url: string; token: string }) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const join = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ url: string; token: string }>("/api/admin/workspace", { method: "POST", body: JSON.stringify({ what: "huddle", action: "join", channel }) });
      onJoined(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span style={{ position: "relative" }}>
      <button type="button" className={`btn btn-xs ${participants.length ? "btn-solid" : ""}`} onClick={join} disabled={busy} title={participants.length ? `In the huddle: ${participants.map(names).join(", ")}` : "Start a huddle (voice, video, screen share)"}>
        <Icon name="video" size={14} /> {participants.length ? `Join huddle (${participants.length})` : "Huddle"}
      </button>
      {error && (
        <span className="st-popover st-popRight" role="alert" style={{ width: 300, padding: 10 }}>
          {error}{" "}
          <button type="button" className="text-link" onClick={() => setError(null)}>
            OK
          </button>
        </span>
      )}
    </span>
  );
}

export function HuddlePanel({ channel, title, join, onLeave }: { channel: string; title: string; join: { url: string; token: string }; onLeave: () => void }) {
  const room = useRef<Room | null>(null);
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [state, setState] = useState<"connecting" | "live" | "error">("connecting");
  const [error, setError] = useState<string | null>(null);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(false);
  const [screen, setScreen] = useState(false);
  const audio = useRef<HTMLDivElement>(null);

  const leave = useCallback(async () => {
    room.current?.disconnect();
    room.current = null;
    fetch("/api/admin/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ what: "huddle", action: "leave", channel }) }).catch(() => {});
    onLeave();
  }, [channel, onLeave]);

  useEffect(() => {
    let stop = false;
    let ping: ReturnType<typeof setInterval> | undefined;
    (async () => {
      try {
        const lk = await import("livekit-client");
        const r = new lk.Room({ adaptiveStream: true, dynacast: true });
        room.current = r;
        const refresh = () => {
          const list: Participant[] = [r.localParticipant, ...r.remoteParticipants.values()];
          setTiles(
            list.map((p) => ({
              id: p.identity,
              name: p.name || "Teammate",
              local: p === r.localParticipant,
              speaking: p.isSpeaking,
              muted: !p.isMicrophoneEnabled,
              video: p.getTrackPublication(lk.Track.Source.Camera)?.track ?? null,
              screen: p.getTrackPublication(lk.Track.Source.ScreenShare)?.track ?? null,
            })),
          );
        };
        for (const ev of [
          lk.RoomEvent.ParticipantConnected,
          lk.RoomEvent.ParticipantDisconnected,
          lk.RoomEvent.TrackSubscribed,
          lk.RoomEvent.TrackUnsubscribed,
          lk.RoomEvent.LocalTrackPublished,
          lk.RoomEvent.LocalTrackUnpublished,
          lk.RoomEvent.ActiveSpeakersChanged,
          lk.RoomEvent.TrackMuted,
          lk.RoomEvent.TrackUnmuted,
        ])
          r.on(ev, refresh);
        r.on(lk.RoomEvent.TrackSubscribed, (track) => {
          if (track.kind === lk.Track.Kind.Audio && audio.current) audio.current.appendChild(track.attach());
        });
        r.on(lk.RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((el) => el.remove()));
        r.on(lk.RoomEvent.Disconnected, () => !stop && onLeave());
        await r.connect(join.url, join.token);
        if (stop) return r.disconnect();
        await r.localParticipant.setMicrophoneEnabled(true).catch(() => setMic(false));
        setState("live");
        refresh();
        ping = setInterval(() => fetch("/api/admin/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ what: "huddle", action: "ping", channel }) }).catch(() => {}), 30_000);
      } catch (e) {
        setState("error");
        setError((e as Error).message || "Couldn't connect to the huddle.");
      }
    })();
    const onUnload = () => navigator.sendBeacon?.("/api/admin/workspace", new Blob([JSON.stringify({ what: "huddle", action: "leave", channel })], { type: "application/json" }));
    window.addEventListener("pagehide", onUnload);
    return () => {
      stop = true;
      clearInterval(ping);
      window.removeEventListener("pagehide", onUnload);
      room.current?.disconnect();
    };
  }, [join, channel, onLeave]);

  const toggle = async (what: "mic" | "cam" | "screen") => {
    const lp = room.current?.localParticipant;
    if (!lp) return;
    try {
      if (what === "mic") setMic(!!(await lp.setMicrophoneEnabled(!mic)) || !mic);
      if (what === "cam") setCam(!!(await lp.setCameraEnabled(!cam)) || !cam);
      if (what === "screen") setScreen(!!(await lp.setScreenShareEnabled(!screen, { audio: true })) || !screen);
    } catch (e) {
      setError((e as Error).message || "Your browser blocked that. Check the site's camera, microphone and screen permissions.");
    }
  };

  return (
    <section className="st-huddle" aria-label={`Huddle in ${title}`}>
      <header className="st-huddleHead">
        <strong>Huddle · {title}</strong>
        <span className="hint">{state === "connecting" ? "Connecting…" : state === "live" ? `${tiles.length} in the huddle` : "Not connected"}</span>
      </header>
      {error && (
        <p className="st-chatError" role="alert">
          {error}
        </p>
      )}
      <div className="st-huddleGrid">
        {tiles.map((t) => (
          <VideoTile key={t.id} t={t} />
        ))}
      </div>
      <div ref={audio} hidden />
      <div className="st-huddleBar">
        <button type="button" className="btn btn-xs" aria-pressed={mic} onClick={() => toggle("mic")}>
          {mic ? "Mute" : "Unmute"}
        </button>
        <button type="button" className="btn btn-xs" aria-pressed={cam} onClick={() => toggle("cam")}>
          {cam ? "Stop video" : "Video"}
        </button>
        <button type="button" className="btn btn-xs" aria-pressed={screen} onClick={() => toggle("screen")}>
          {screen ? "Stop sharing" : "Share screen"}
        </button>
        <button type="button" className="btn btn-xs btn-danger" onClick={leave}>
          Leave
        </button>
      </div>
    </section>
  );
}
