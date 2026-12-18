/**
 * A natural human voice for the audio guide, from ElevenLabs
 * (eleven_multilingual_v2: their most natural long-form model).
 *
 * Without ELEVENLABS_API_KEY the guide still works: the visitor's browser
 * reads the same words with its own voice.
 */

export const DEFAULT_VOICE_ID = 'EXAVITQu4vr4xnSDxMaL'; // "Sarah": warm, clear, unhurried
export const DEFAULT_VOICE_MODEL = 'eleven_multilingual_v2';

export class VoiceError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

export async function speak(text: string, opts: { apiKey: string; voiceId: string; model: string }): Promise<Buffer> {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(opts.voiceId)}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': opts.apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({
      text,
      model_id: opts.model,
      voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.2, use_speaker_boost: true },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new VoiceError(`Voice service ${res.status}: ${detail.slice(0, 200)}`, res.status);
  }
  return Buffer.from(await res.arrayBuffer());
}
