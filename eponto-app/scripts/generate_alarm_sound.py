"""
Generates a crisp, high-attention 5.2-second alarm chime WAV file (16-bit PCM, 44.1 kHz mono)
for "Meu e-Ponto" Android & iOS alarm notifications.
Three urgent ascending triple-tone chimes (880 Hz -> 1174.66 Hz -> 1567.98 Hz with soft harmonic
overtones and clean envelope so it cuts through ambient office noise without harsh clipping).
"""

import math
import os
import struct
import wave

SAMPLE_RATE = 44100


def synth_alarm_wav(out_path: str) -> None:
    duration = 5.2
    total_samples = int(SAMPLE_RATE * duration)
    samples = [0.0] * total_samples

    # 3 repeating energetic alarm bursts at t = 0.05s, 1.75s, 3.45s
    burst_starts = [0.05, 1.75, 3.45]
    notes = [
        (0.00, 0.22, 880.0),    # A5
        (0.26, 0.22, 1174.66),  # D6
        (0.52, 0.22, 1567.98),  # G6
        (0.78, 0.45, 1760.0),   # A6 sustained peak
    ]

    for b_start in burst_starts:
        for rel_t, note_dur, freq in notes:
            start_idx = int((b_start + rel_t) * SAMPLE_RATE)
            end_idx = min(total_samples, int((b_start + rel_t + note_dur) * SAMPLE_RATE))
            n_len = max(1, end_idx - start_idx)
            attack = int(0.012 * SAMPLE_RATE)
            release = int(0.055 * SAMPLE_RATE)

            for i in range(n_len):
                t = i / SAMPLE_RATE
                # Clean ADSR envelope
                if i < attack:
                    env = i / max(1, attack)
                elif i > n_len - release:
                    env = max(0.0, (n_len - i) / max(1, release))
                else:
                    env = 1.0 - 0.15 * (i / n_len)

                # Rich bell-alarm timbre (fundamental + 2nd & 3rd harmonics)
                val = (
                    0.68 * math.sin(2.0 * math.pi * freq * t)
                    + 0.22 * math.sin(2.0 * math.pi * (freq * 2.0) * t)
                    + 0.10 * math.sin(2.0 * math.pi * (freq * 3.0) * t)
                )
                samples[start_idx + i] += val * env * 0.85

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with wave.open(out_path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray()
        for s in samples:
            clamped = max(-0.98, min(0.98, s))
            frames.extend(struct.pack("<h", int(clamped * 32767)))
        wf.writeframes(bytes(frames))


def main() -> None:
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    targets = [
        os.path.join(root, "assets", "alarm.wav"),
        os.path.join(root, "android", "app", "src", "main", "res", "raw", "alarm.wav"),
    ]
    for path in targets:
        synth_alarm_wav(path)
        size_kb = os.path.getsize(path) / 1024.0
        print(f"Generated {path} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
