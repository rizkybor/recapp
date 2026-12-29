import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { z } from 'zod';

import { BusyError, UserError } from './errors.ts';
import { type Generate, noteSchema } from './summarize.ts';

export const PROVIDERS = ['claude', 'gemini', 'gpt'] as const;
/** Dikirim aplikasi di setiap permintaan. Key hanya ada di memori selama pekerjaan berjalan. */
export type AiConfig = { provider: (typeof PROVIDERS)[number]; model: string; key: string };
type Provider = { label: string; create: (model: string, apiKey: string) => Generate };

const refused = () => new UserError('Isi rekaman ini tidak bisa dirangkum oleh AI.');

const claude: Provider = {
  label: 'Claude',
  create: (model, apiKey) => {
    const client = new Anthropic({ apiKey });
    // Haiku tidak punya model pengganti di sisi server.
    const fallback = model.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const };
    return async (system, input) => {
      for (let attempt = 1; ; attempt++) {
        const message = await client.beta.messages
          .stream({
            model,
            max_tokens: 64000,
            thinking: { type: 'adaptive' },
            output_config: { effort: 'medium', format: betaZodOutputFormat(noteSchema) },
            ...fallback,
            system,
            messages: [{ role: 'user', content: input }],
          })
          .finalMessage();
        if (message.stop_reason === 'end_turn') {
          const text = message.content.findLast((b) => b.type === 'text');
          if (text) return noteSchema.parse(JSON.parse(text.text));
        }
        if (message.stop_reason === 'refusal') throw refused();
        if (message.stop_reason !== 'schema_enforcement_failed' || attempt >= 2) {
          throw new Error(`Claude berhenti tanpa hasil: ${message.stop_reason}`);
        }
      }
    };
  },
};

const gemini: Provider = {
  label: 'Gemini',
  create: (model, apiKey) => {
    const client = new GoogleGenAI({ apiKey });
    return async (system, input) => {
      const result = await client.interactions.create(
        {
          model,
          system_instruction: system,
          input,
          store: false,
          response_format: { type: 'text', mime_type: 'application/json', schema: z.toJSONSchema(noteSchema) },
        },
        { timeout_ms: 5 * 60_000 },
      );
      if (result.status !== 'completed' || !result.output_text) throw new Error(`Gemini berhenti tanpa hasil: ${result.status}`);
      return noteSchema.parse(JSON.parse(result.output_text));
    };
  },
};

const gpt: Provider = {
  label: 'GPT',
  create: (model, apiKey) => {
    const client = new OpenAI({ apiKey });
    return async (system, input) => {
      const result = await client.responses.parse({
        model,
        instructions: system,
        input,
        store: false,
        text: { format: zodTextFormat(noteSchema, 'catatan') },
      });
      if (result.output.some((o) => o.type === 'message' && o.content.some((c) => c.type === 'refusal'))) throw refused();
      if (!result.output_parsed) throw new Error(`GPT berhenti tanpa hasil: ${result.incomplete_details?.reason ?? result.status}`);
      return result.output_parsed;
    };
  },
};

const providers: Record<AiConfig['provider'], Provider> = { claude, gemini, gpt };

/** Menerjemahkan galat layanan AI menjadi pesan yang bisa ditindaklanjuti pengguna. */
export function explain(label: string, model: string, e: unknown): unknown {
  if (e instanceof UserError || !(e instanceof Error)) return e;
  const { status, statusCode, body } = e as Error & { status?: unknown; statusCode?: unknown; body?: unknown };
  const code = Number(status ?? statusCode);
  const detail = `${e.message} ${typeof body === 'string' ? body : ''}`;
  const because = (message: string) => new UserError(message, { cause: e });
  if (code === 401 || code === 403 || (code === 400 && /api.?key/i.test(detail))) return because(`Key ${label} ditolak. Periksa key di Pengaturan.`);
  if (code === 402 || /credit balance|insufficient_quota/i.test(detail)) return because(`Saldo ${label} habis. Isi saldo atau pilih AI lain di Pengaturan.`);
  if (code === 404) return because(`Model ${model} tidak ditemukan di ${label}. Periksa nama model di Pengaturan.`);
  if (code === 429) return new BusyError(`Batas pemakaian ${label} untuk model ${model} tercapai. Coba lagi nanti atau pilih model lain.`, { cause: e });
  if (code === 400) return because(`Model ${model} tidak bisa dipakai untuk membuat catatan. Pilih model lain di Pengaturan.`);
  if (code >= 500 || /timeout|timed out|ContinuationInterrupted/i.test(`${e.name} ${e.message}`)) {
    return new BusyError(`${label} sedang sibuk. Coba lagi nanti atau pilih model lain di Pengaturan.`, { cause: e });
  }
  return e;
}

export function createGenerate({ provider, model, key }: AiConfig): Generate {
  const { label, create } = providers[provider];
  const generate = create(model, key);
  return async (system, input) => {
    try {
      return await generate(system, input);
    } catch (e) {
      throw explain(label, model, e);
    }
  };
}

const CHECK_MS = 50_000;

/** Permintaan kecil untuk memastikan key dan model benar-benar bisa membuat catatan. */
export async function checkAi(config: AiConfig) {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new BusyError(`${providers[config.provider].label} belum menjawab dalam 50 detik. Coba lagi nanti atau pilih model lain.`)), CHECK_MS);
  });
  try {
    await Promise.race([createGenerate(config)('Isi title dan summary dengan "ok". Kosongkan sections dan tasks.', 'Tes koneksi.'), late]);
  } finally {
    clearTimeout(timer);
  }
}
