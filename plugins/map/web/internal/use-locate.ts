import { useEffect, useRef, useState } from "react";
import type { MapLocate, MapLocateState } from "../slots";

/** How old a cached fix the browser may hand back, ms. */
const MAX_FIX_AGE_MS = 10_000;
/** How long the browser may look for a fix before it says it found none, ms. */
const FIX_TIMEOUT_MS = 20_000;

/**
 * The host's locate-me control: nothing is asked of the browser until the
 * first press, which starts watching the device's position (the browser's
 * own push of each new fix — no polling) for as long as the map is mounted.
 * The first fix after a press, and each press once there is a fix, bump
 * `centerRequest` (the renderer flies there). A refusal is `denied` and stops
 * the watch; a press asks again. A failure before any fix is `failed` with the
 * browser's reason; one after a fix keeps the last fix (the device is still
 * where it was last seen, and the watch goes on).
 *
 * `enabled: false` (the host offers no control): `null`, and nothing watched.
 */
export function useLocate(enabled: boolean): MapLocate | null {
  const [state, setState] = useState<MapLocateState>({ kind: "off" });
  const [centerRequest, setCenterRequest] = useState(0);
  const watch = useRef<number | null>(null);
  // A press waiting for its fix: the fix that answers it centres the map.
  const centerOnFix = useRef(false);
  const hasFix = useRef(false);

  const stop = () => {
    if (watch.current === null) return;
    navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
  };
  // Unmounted, or the control withdrawn: nothing is watched any more.
  useEffect(() => {
    if (!enabled) stop();
    return stop;
  }, [enabled]);

  if (!enabled) return null;

  const start = () => {
    if (!("geolocation" in navigator)) {
      setState({
        kind: "failed",
        reason: "This browser can't tell where you are.",
      });
      return;
    }
    centerOnFix.current = true;
    setState({ kind: "locating" });
    watch.current = navigator.geolocation.watchPosition(
      (pos) => {
        hasFix.current = true;
        setState({
          kind: "located",
          fix: {
            position: {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            },
            accuracyM: pos.coords.accuracy,
          },
        });
        if (centerOnFix.current) {
          centerOnFix.current = false;
          setCenterRequest((n) => n + 1);
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          stop();
          hasFix.current = false;
          centerOnFix.current = false;
          setState({ kind: "denied" });
          return;
        }
        // The device is still where it was last seen; the watch goes on.
        if (hasFix.current) return;
        stop();
        centerOnFix.current = false;
        setState({
          kind: "failed",
          reason:
            err.code === err.TIMEOUT
              ? "Couldn't find where you are in time."
              : "Couldn't find where you are.",
        });
      },
      {
        enableHighAccuracy: true,
        maximumAge: MAX_FIX_AGE_MS,
        timeout: FIX_TIMEOUT_MS,
      },
    );
  };

  const locate = () => {
    switch (state.kind) {
      case "located":
        setCenterRequest((n) => n + 1);
        return;
      case "locating":
        return;
      case "off":
      case "denied":
      case "failed":
        stop();
        start();
        return;
    }
  };

  return { state, locate, centerRequest };
}
