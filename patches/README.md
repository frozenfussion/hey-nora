# Patches for Vui

`install.sh` applies these to the pinned Vui checkout.

## vui-realtime-continuation.patch

When you pause mid-sentence and carry on talking, Vui calls
`start_recording(continuation=True)` on its realtime recording sink. That
sink's `start_recording()` did not accept the `continuation` argument. The
call raised a `TypeError` that stopped Vui's speech-recognition loop, so Nora
went deaf until Vui was restarted. The patch adds the argument and passes it
on, as Vui's own browser sink already does.

## vui-realtime-stale-turn-done.patch

After an interruption, Vui can deliver the previous turn's "turn done" signal
just after the realtime adapter opens the next response. The adapter then
closed that new response immediately, before any audio, so every later answer
reached the page empty. The patch only ends a response once it has produced
text or audio.
