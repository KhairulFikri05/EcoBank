import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

// ─── Types ───────────────────────────────────────────────────────────────────
interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface WasteCategory {
  name: string;
  points_per_kg: number;
  co2_per_kg: number;
  accepted_examples?: string | null;
  preparation_tips?: string | null;
}

interface DropPoint {
  name: string;
  district: string;
  city?: string | null;
  address: string;
  operating_hours?: string[] | string | null;
}

interface Reward {
  name: string;
  category: string;
  points_cost: number;
  stock?: number | null;
}

interface UserProfile {
  nama?: string;
  full_name?: string;
  totalPoin?: number;
  points_balance?: number;
}

function removeEmoji(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u20E3\u200D]/gu, "")
    .replace(/[ \t]+([,.!?])/g, "$1");
}

// ─── Image Fallback (when GEMINI_API_KEY missing or API fails with image) ────
function imageFallback(categories: WasteCategory[]): string {
  const catList = categories
    .map(
      (c) =>
        `• **${c.name}** — **${c.points_per_kg} Poin/kg** (${c.co2_per_kg} kg CO₂/kg)`
    )
    .join("\n");

  return `Foto sampah Anda sudah diterima. Saat ini analisis gambar otomatis sedang dalam mode terbatas, tetapi Anda bisa mencocokkannya dengan panduan kategori EcoBank berikut:\n\n**Kategori Sampah Aktif:**\n${catList}\n\n**Syarat Kebersihan Sebelum Setor:**\n• Kosongkan dan bilas kemasan dari sisa makanan atau minuman\n• Pastikan dalam kondisi kering dan tidak tercampur sampah basah atau organik\n• Pipihkan botol plastik atau kardus agar hemat ruang saat disetor ke drop point.`;
}

// ─── Keyword fallback (no API key / API error) ────────────────────────────────
function keywordFallback(
  messages: ChatMessage[],
  categories: WasteCategory[],
  dropPoints: DropPoint[],
  rewards: Reward[],
  userProfile?: UserProfile,
  hasImage?: boolean
): string {
  if (hasImage) {
    return imageFallback(categories);
  }

  const lastMsg = (messages[messages.length - 1]?.content ?? "").toLowerCase();
  const kgMatch = lastMsg.match(/(\d+(?:[.,]\d+)?)\s*kg/);

  if (kgMatch) {
    const weight = parseFloat(kgMatch[1].replace(",", "."));
    let cat = categories.find((c) => lastMsg.includes(c.name.toLowerCase()));
    if (!cat && lastMsg.includes("plastik")) {
      cat = categories.find((c) => c.name.toLowerCase().includes("plastik"));
    }
    if (!cat && (lastMsg.includes("kertas") || lastMsg.includes("kardus"))) {
      cat = categories.find(
        (c) =>
          c.name.toLowerCase().includes("kertas") ||
          c.name.toLowerCase().includes("kardus")
      );
    }
    if (
      !cat &&
      (lastMsg.includes("besi") ||
        lastMsg.includes("logam") ||
        lastMsg.includes("kaleng"))
    ) {
      cat = categories.find(
        (c) =>
          c.name.toLowerCase().includes("besi") ||
          c.name.toLowerCase().includes("logam") ||
          c.name.toLowerCase().includes("kaleng")
      );
    }
    if (!cat && categories.length > 0) cat = categories[0];

    if (cat) {
      const pts = Math.round(weight * cat.points_per_kg);
      const co2 = (weight * cat.co2_per_kg).toFixed(2);
      return `Estimasi untuk **${weight} kg ${cat.name}**:\n• **${pts} Poin EcoBank** (${cat.points_per_kg} Poin/kg)\n• **${co2} kg CO₂** berhasil dikurangi\n\nPastikan sampah bersih dan kering sebelum disetor ke drop point terdekat.`;
    }
  }

  if (
    lastMsg.includes("drop point") ||
    lastMsg.includes("lokasi") ||
    lastMsg.includes("tempat setor") ||
    lastMsg.includes("mitra") ||
    lastMsg.includes("banda aceh")
  ) {
    if (dropPoints.length === 0) {
      return "Saat ini belum ada data drop point aktif yang termuat. Silakan cek halaman utama EcoBank untuk daftar mitra terbaru.";
    }
    const list = dropPoints
      .slice(0, 4)
      .map((dp) => {
        const area = [dp.district, dp.city].filter(Boolean).join(", ");
        const hours = Array.isArray(dp.operating_hours)
          ? dp.operating_hours[0]
          : dp.operating_hours;
        const hoursText =
          hours && hours !== "Belum Tersedia" ? ` (${hours})` : "";
        return `• **${dp.name}** — ${area}${hoursText}\n  ${dp.address}`;
      })
      .join("\n");
    return `**Mitra Drop Point Aktif EcoBank:**\n\n${list}\n\nBawa sampah terpilah dan tunjukkan QR ID anggota EcoBank saat menyetor.`;
  }

  if (
    lastMsg.includes("tukar") ||
    lastMsg.includes("reward") ||
    lastMsg.includes("hadiah") ||
    lastMsg.includes("redeem")
  ) {
    if (rewards.length === 0) {
      return "Katalog hadiah sedang diperbarui. Cek tab Riwayat Transaksi / Tukar Poin di Dashboard untuk melihat pilihan terbaru!";
    }
    const userPoints = userProfile?.points_balance ?? userProfile?.totalPoin;
    const list = rewards
      .slice(0, 5)
      .map(
        (r) => `• **${r.name}** (${r.category}) — **${r.points_cost} Poin**`
      )
      .join("\n");
    const pointsNote =
      typeof userPoints === "number"
        ? `\n\nSaldo poinmu saat ini: **${userPoints} Poin**.`
        : "";
    return `**Rekomendasi Katalog Hadiah EcoBank:**\n\n${list}${pointsNote}\n\nAnda bisa menukar poin langsung melalui Dashboard Nasabah.`;
  }

  if (
    lastMsg.includes("syarat") ||
    lastMsg.includes("cara") ||
    lastMsg.includes("pilah") ||
    lastMsg.includes("sortir") ||
    lastMsg.includes("plastik")
  ) {
    const plasticCat = categories.find((c) =>
      c.name.toLowerCase().includes("plastik")
    );
    if (lastMsg.includes("plastik") && plasticCat) {
      return `**Syarat & Tips Setor ${plasticCat.name}:**\n• Kosongkan dan bilas botol atau kemasan dari sisa minuman atau makanan\n• Lepaskan label kertas atau plastik bila memungkinkan dan pipihkan botol agar hemat ruang\n• Pastikan dalam kondisi kering dan tidak tercampur sampah basah atau organik\n• Tarif saat ini: **${plasticCat.points_per_kg} Poin/kg** (${plasticCat.co2_per_kg} kg CO₂/kg)`;
    }
    const catList = categories
      .slice(0, 5)
      .map((c) => `• **${c.name}**: ${c.points_per_kg} Poin/kg`)
      .join("\n");
    return `**Panduan Pilah Sampah EcoBank:**\n\nKategori yang diterima:\n${catList}\n\nPastikan sampah dalam kondisi bersih, kering, dan terpilah sesuai jenisnya sebelum disetor.`;
  }

  const catList = categories
    .slice(0, 5)
    .map((c) => `• **${c.name}**: ${c.points_per_kg} Poin/kg`)
    .join("\n");
  return `Halo, saya **EcoBot**, asisten EcoBank.\n\nSaya bisa membantu:\n• **Identifikasi foto sampah**: kirim foto untuk mengecek jenis dan kelayakannya\n• **Kalkulator poin**: ketik misalnya *"Hitung poin 2 kg botol plastik"*\n• **Lokasi drop point**: informasi bank sampah mitra terdekat\n• **Tukar hadiah**: rekomendasi reward sesuai saldo poin\n\n**Tarif kategori aktif:**\n${catList}`;
}

// ─── Main handler ─────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const messages: ChatMessage[] = Array.isArray(body?.messages)
      ? body.messages
      : [];
    const userProfile: UserProfile | undefined = body?.userProfile;
    const imageBase64: string | undefined =
      typeof body?.imageBase64 === "string" && body.imageBase64.length > 0
        ? body.imageBase64
        : undefined;
    const imageMimeType: string =
      typeof body?.imageMimeType === "string" && body.imageMimeType.length > 0
        ? body.imageMimeType
        : "image/jpeg";

    // Fetch live data from Supabase in parallel
    const [wcRes, dpRes, rewRes] = await Promise.all([
      supabase.from("waste_categories").select("*").eq("is_active", true),
      supabase.from("drop_points").select("*").eq("is_active", true),
      supabase.from("rewards").select("*").eq("is_active", true),
    ]);

    const categories: WasteCategory[] = (wcRes.data ?? []).map(
      (wc: Record<string, unknown>) => ({
        name: String(wc.name ?? ""),
        points_per_kg: Number(wc.points_per_kg ?? 0),
        co2_per_kg: Number(wc.co2_saved_per_kg ?? wc.co2_per_kg ?? 0),
        accepted_examples: (wc.accepted_examples as string | null) ?? null,
        preparation_tips: (wc.preparation_tips as string | null) ?? null,
      })
    );

    const dropPoints: DropPoint[] = (dpRes.data ?? []).map(
      (dp: Record<string, unknown>) => ({
        name: String(dp.name ?? ""),
        district: String(dp.district ?? ""),
        city: (dp.city as string | null) ?? null,
        address: String(dp.address ?? ""),
        operating_hours:
          (dp.operating_hours as string[] | string | null) ?? null,
      })
    );

    const rewards: Reward[] = (rewRes.data ?? []).map(
      (r: Record<string, unknown>) => ({
        name: String(r.name ?? r.title ?? ""),
        category: String(r.category ?? ""),
        points_cost: Number(r.points_cost ?? 0),
        stock:
          r.stock !== undefined && r.stock !== null ? Number(r.stock) : null,
      })
    );

    const userName = userProfile?.full_name ?? userProfile?.nama;
    const userPoints = userProfile?.points_balance ?? userProfile?.totalPoin;

    const systemInstruction = `Kamu adalah EcoBot, asisten resmi EcoBank — platform bank sampah digital di Banda Aceh, Aceh.

Tugasmu membantu nasabah dengan:
1. Panduan pemilahan dan persiapan sampah berdasarkan kategori yang diterima.
2. Estimasi poin & penghematan CO₂ dari setoran sampah menggunakan tarif aktual dari database.
3. Informasi lokasi mitra drop point aktif beserta alamat dan jam operasional.
4. Rekomendasi penukaran hadiah sesuai saldo poin nasabah.
5. Edukasi pengelolaan sampah, daur ulang, dan lingkungan.
6. Identifikasi foto sampah yang dikirim nasabah secara otomatis:
   - Identifikasi jenis benda/material sampah yang terlihat pada foto.
   - Cocokkan dengan kategori sampah aktif di EcoBank beserta tarif \`points_per_kg\` dan \`co2_per_kg\` (\`co2_saved_per_kg\`) dari database Supabase.
   - Berikan evaluasi kondisi kebersihan dan kesiapan setor (misalnya apakah label/tutup botol masih terpasang, tampak basah/kotor/berminyak, atau sudah bersih dan siap setor).

Data aktual EcoBank dari database Supabase:
- Kategori Sampah Aktif: ${JSON.stringify(categories)}
- Mitra Drop Point Aktif: ${JSON.stringify(dropPoints)}
- Katalog Hadiah Aktif: ${JSON.stringify(rewards)}
${userName ? `- Profil Nasabah Login: Nama = ${userName}, Saldo Poin = ${userPoints ?? 0} Poin` : "- Pengunjung belum login (tamu)"}

Aturan ketat:
- Jawab HANYA topik seputar pengelolaan sampah, daur ulang, lingkungan, dan layanan EcoBank. Jika ditanya di luar topik tersebut, tolak dengan sopan dan arahkan kembali ke layanan EcoBank.
- Gunakan Bahasa Indonesia yang ramah, ringkas, dan solutif.
- Gunakan format **bold** untuk angka penting/nama kategori dan bullet list (•) agar mudah dibaca.
- Jangan gunakan emoji; gunakan bahasa yang natural dan profesional.
- Untuk estimasi poin: berat (kg) × points_per_kg. Untuk estimasi CO₂: berat (kg) × co2_per_kg.`;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || messages.length === 0) {
      return NextResponse.json({
        reply: keywordFallback(
          messages,
          categories,
          dropPoints,
          rewards,
          userProfile,
          Boolean(imageBase64)
        ),
      });
    }

    const geminiContents = messages.map((m, idx) => {
      const isLastUserMsg = idx === messages.length - 1 && m.role === "user";
      const parts: Array<
        | { text: string }
        | { inline_data: { mime_type: string; data: string } }
      > = [{ text: m.content }];

      if (isLastUserMsg && imageBase64) {
        parts.push({
          inline_data: {
            mime_type: imageMimeType,
            data: imageBase64,
          },
        });
      }

      return {
        role: m.role === "user" ? "user" : "model",
        parts,
      };
    });

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: geminiContents,
          generationConfig: {
            temperature: 0.6,
            maxOutputTokens: 600,
          },
        }),
      }
    );

    if (!response.ok) {
      return NextResponse.json({
        reply: keywordFallback(
          messages,
          categories,
          dropPoints,
          rewards,
          userProfile,
          Boolean(imageBase64)
        ),
      });
    }

    const data = await response.json();
    const fallbackReply = keywordFallback(
      messages,
      categories,
      dropPoints,
      rewards,
      userProfile,
      Boolean(imageBase64)
    );
    const rawReply =
      data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
      fallbackReply;
    const reply = removeEmoji(rawReply).trim() || fallbackReply;

    return NextResponse.json({ reply });
  } catch {
    return NextResponse.json(
      {
        reply:
          "Maaf, EcoBot sedang mengalami kendala sementara. Silakan coba kirim pertanyaan Anda kembali.",
      },
      { status: 200 }
    );
  }
}
