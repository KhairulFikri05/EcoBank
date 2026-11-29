"use client";

import { useState, useEffect, useRef, Fragment, type ChangeEvent } from "react";
import { usePathname } from "next/navigation";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  imagePreviewUrl?: string;
}

interface PendingImage {
  previewUrl: string;
  base64: string;
  mimeType: string;
}

interface StoredUserProfile {
  nama?: string;
  full_name?: string;
  totalPoin?: number;
  points_balance?: number;
}

const MASCOT_SRC = "/images/maskot_ecobank.png";
const DEFAULT_IMAGE_PROMPT =
  "Tolong identifikasi jenis sampah di foto ini, cek kelayakannya, dan estimasi poin per kg-nya";

const QUICK_PROMPTS = [
  "Hitung poin 2 kg plastik",
  "Drop point Banda Aceh",
  "Syarat botol plastik",
  "Rekomendasi tukar poin",
];

function createGreeting(name?: string): ChatMessage {
  const sapaan = name ? `Halo **${name}**! ` : "Halo Sobat EcoBank!";
  return {
    role: "assistant",
    content: `${sapaan} Saya **EcoBot**, asisten AI resmi EcoBank.\n\nTanyakan apa saja seputar pilah sampah, estimasi poin setoran, lokasi drop point, atau kirim **foto sampah** untuk dicek jenis & kelayakannya!`,
  };
}

function compressImageFile(file: File): Promise<PendingImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Format gambar tidak valid"));
      img.onload = () => {
        const maxWidth = 800;
        let targetWidth = img.width;
        let targetHeight = img.height;

        if (targetWidth > maxWidth) {
          targetHeight = Math.round((img.height * maxWidth) / targetWidth);
          targetWidth = maxWidth;
        }

        const canvas = document.createElement("canvas");
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas tidak tersedia"));
          return;
        }

        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
        const mimeType = "image/jpeg";
        const dataUrl = canvas.toDataURL(mimeType, 0.8);
        const base64 = dataUrl.split(",")[1] ?? "";

        resolve({
          previewUrl: dataUrl,
          base64,
          mimeType,
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function renderFormattedText(text: string) {
  const lines = text.split("\n");
  return lines.map((line, lineIdx) => {
    const trimmed = line.trim();
    const isBullet =
      trimmed.startsWith("• ") ||
      trimmed.startsWith("- ") ||
      trimmed.startsWith("* ");
    const cleanLine = isBullet ? trimmed.slice(2) : line;

    const parts = cleanLine.split(/(\*\*[^*]+\*\*)/g);
    const renderedParts = parts.map((part, partIdx) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={partIdx} className="font-bold">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <Fragment key={partIdx}>{part}</Fragment>;
    });

    if (isBullet) {
      return (
        <div key={lineIdx} className="flex items-start gap-1.5 pl-1 my-0.5">
          <span className="text-emerald-600 font-bold leading-5">•</span>
          <span className="flex-1">{renderedParts}</span>
        </div>
      );
    }

    if (trimmed === "") {
      return <div key={lineIdx} className="h-1.5" />;
    }

    return (
      <p key={lineIdx} className="leading-relaxed">
        {renderedParts}
      </p>
    );
  });
}

export default function EcoBotWidget() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [showSpeechBubble, setShowSpeechBubble] = useState(false);
  const [bubbleDismissed, setBubbleDismissed] = useState(false);
  const [userProfile, setUserProfile] = useState<StoredUserProfile | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    createGreeting(),
  ]);
  const [input, setInput] = useState("");
  const [pendingImage, setPendingImage] = useState<PendingImage | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [justReplied, setJustReplied] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isHiddenRoute =
    pathname?.startsWith("/admin") ||
    pathname?.startsWith("/login") ||
    pathname?.startsWith("/register");

  useEffect(() => {
    try {
      const raw = localStorage.getItem("ecobank_user_profile");
      if (raw) {
        const parsed = JSON.parse(raw) as StoredUserProfile;
        setUserProfile(parsed);
        const userName = parsed.full_name ?? parsed.nama;
        if (userName) {
          setMessages((prev) =>
            prev.length === 1 && prev[0].role === "assistant"
              ? [createGreeting(userName)]
              : prev
          );
        }
      }
    } catch {
      // Ignore malformed localStorage
    }
  }, [pathname]);

  // Auto-show speech bubble 3 seconds after page load when closed
  useEffect(() => {
    if (isHiddenRoute || isOpen || bubbleDismissed) return;
    const timer = setTimeout(() => {
      setShowSpeechBubble(true);
    }, 3000);
    return () => clearTimeout(timer);
  }, [isHiddenRoute, isOpen, bubbleDismissed]);

  // Auto-scroll to bottom on new messages or loading state
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isLoading, isOpen]);

  if (isHiddenRoute) return null;

  const triggerPopAnimation = () => {
    setJustReplied(true);
    setTimeout(() => setJustReplied(false), 650);
  };

  const handleOpenChat = () => {
    setIsOpen(true);
    setShowSpeechBubble(false);
  };

  const handleReset = () => {
    const userName = userProfile?.full_name ?? userProfile?.nama;
    setMessages([createGreeting(userName)]);
    setInput("");
    setPendingImage(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleImageSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setPendingImage(compressed);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            "Maaf, gambar tersebut gagal diproses. Pastikan file berupa foto JPG/PNG yang valid ya!",
        },
      ]);
    } finally {
      e.target.value = "";
    }
  };

  const sendMessage = async (textToSend?: string) => {
    const trimmedInput = (textToSend ?? input).trim();
    const attachedImage = textToSend ? null : pendingImage;

    if ((!trimmedInput && !attachedImage) || isLoading) return;

    const finalContent =
      trimmedInput || (attachedImage ? DEFAULT_IMAGE_PROMPT : "");

    const userMsg: ChatMessage = {
      role: "user",
      content: finalContent,
      imagePreviewUrl: attachedImage?.previewUrl,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (!textToSend) {
      setInput("");
      setPendingImage(null);
    }
    setLoadingStateAndSend(nextMessages, attachedImage);
  };

  const setLoadingStateAndSend = async (
    nextMessages: ChatMessage[],
    attachedImage: PendingImage | null
  ) => {
    setIsLoading(true);
    try {
      const apiMessages = nextMessages.map(({ role, content }) => ({
        role,
        content,
      }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: apiMessages,
          userProfile,
          ...(attachedImage
            ? {
                imageBase64: attachedImage.base64,
                imageMimeType: attachedImage.mimeType,
              }
            : {}),
        }),
      });
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            data?.reply ||
            "Maaf, saya belum bisa memproses pertanyaan tersebut. Coba tanyakan hal lain seputar EcoBank ya!",
        },
      ]);
      triggerPopAnimation();
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            "Koneksi terganggu. Pastikan internetmu aktif lalu coba kirim ulang ya! 🌿",
        },
      ]);
      triggerPopAnimation();
    } finally {
      setIsLoading(false);
    }
  };

  const canSend = Boolean((input.trim() || pendingImage) && !isLoading);

  return (
    <>
      <style jsx global>{`
        @keyframes ecobot-float {
          0%,
          100% {
            transform: translateY(0px);
          }
          50% {
            transform: translateY(-6px);
          }
        }
        @keyframes ecobot-think {
          0%,
          100% {
            transform: rotate(-4deg) scale(1);
          }
          50% {
            transform: rotate(4deg) scale(1.04);
          }
        }
        @keyframes ecobot-pop {
          0% {
            transform: scale(1);
          }
          45% {
            transform: scale(1.18);
          }
          100% {
            transform: scale(1);
          }
        }
        .ecobot-anim-float {
          animation: ecobot-float 3.2s ease-in-out infinite;
        }
        .ecobot-anim-think {
          animation: ecobot-think 0.9s ease-in-out infinite;
        }
        .ecobot-anim-pop {
          animation: ecobot-pop 0.55s cubic-bezier(0.34, 1.56, 0.64, 1);
        }
        .ecobot-no-scrollbar::-webkit-scrollbar {
          display: none;
        }
        .ecobot-no-scrollbar {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
      `}</style>

      {/* Kondisi Tertutup: Floating Trigger + Auto Speech Bubble */}
      {!isOpen && (
        <div className="fixed bottom-6 right-6 z-50 flex items-end gap-3">
          {showSpeechBubble && (
            <div className="relative max-w-[230px] rounded-2xl rounded-br-sm bg-white/95 backdrop-blur-md border border-emerald-200 shadow-xl px-3.5 py-2.5 pr-7 text-xs text-slate-700 leading-relaxed animate-in fade-in slide-in-from-right-2 duration-300">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowSpeechBubble(false);
                  setBubbleDismissed(true);
                }}
                aria-label="Tutup pesan sambutan"
                className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer text-[11px] font-bold"
              >
                ✕
              </button>
              <button
                type="button"
                onClick={handleOpenChat}
                className="text-left font-medium text-slate-700 hover:text-emerald-800 transition-colors cursor-pointer"
              >
                Bingung pilah sampah atau cek poin?{" "}
                <span className="font-bold text-emerald-700">Tanya aku!</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleOpenChat}
            aria-label="Buka EcoBot AI"
            className="group relative flex flex-col items-center cursor-pointer focus:outline-none"
          >
            {/* Soft emerald glow behind mascot */}
            <span className="absolute inset-1 rounded-full bg-emerald-400/35 blur-xl group-hover:bg-emerald-400/55 transition-all duration-300 pointer-events-none" />

            {/* 3D Mascot PNG */}
            <div className="relative w-16 h-16 sm:w-[72px] sm:h-[72px] ecobot-anim-float transition-all duration-200 group-hover:scale-105 group-hover:-rotate-3 drop-shadow-[0_10px_18px_rgba(6,78,59,0.28)]">
              <img
                src={MASCOT_SRC}
                alt="EcoBot Maskot 3D"
                className="w-full h-full object-contain select-none"
              />
            </div>

            {/* Compact label pill */}
            <span
              className="relative -mt-1.5 px-3 py-1 rounded-full text-[11px] font-bold text-white shadow-md border border-emerald-300/40 transition-transform duration-200 group-hover:scale-105"
              style={{
                background: "linear-gradient(135deg, #064E3B 0%, #10B981 100%)",
              }}
            >
              Tanya EcoBot
            </span>
          </button>
        </div>
      )}

      {/* Kondisi Terbuka: Chat Drawer */}
      {isOpen && (
        <div
          className="fixed bottom-6 right-6 z-50 w-[360px] sm:w-[400px] h-[540px] max-h-[82vh] rounded-3xl overflow-hidden flex flex-col border border-emerald-200/80 shadow-2xl backdrop-blur-xl bg-white/95"
          style={{ boxShadow: "0 24px 60px rgba(6, 78, 59, 0.25)" }}
        >
          {/* Header */}
          <div
            className="px-4 py-3.5 flex items-center justify-between text-white shrink-0"
            style={{
              background: "linear-gradient(135deg, #064E3B 0%, #047857 100%)",
            }}
          >
            <div className="flex items-center gap-3">
              {/* Header Mascot Avatar with real-time status animation */}
              <div className="relative flex items-center justify-center">
                {isLoading && (
                  <span className="absolute -inset-1 rounded-full border-2 border-emerald-300/80 border-t-white animate-spin pointer-events-none" />
                )}
                <div
                  className={`w-11 h-11 rounded-full overflow-hidden bg-emerald-50 ring-2 ring-emerald-300/70 shadow-inner transition-transform duration-300 ${
                    isLoading
                      ? "ecobot-anim-think"
                      : justReplied
                      ? "ecobot-anim-pop"
                      : "ecobot-anim-float"
                  }`}
                >
                  <img
                    src={MASCOT_SRC}
                    alt="Avatar EcoBot AI"
                    className="w-full h-full object-cover object-[50%_18%] scale-125 select-none"
                  />
                </div>
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#064E3B] ${
                    isLoading ? "bg-amber-400 animate-ping" : "bg-emerald-400"
                  }`}
                />
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm tracking-tight">EcoBot AI</h3>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-100 border border-emerald-300/25">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    {isLoading ? "Berpikir..." : "Aktif"}
                  </span>
                </div>
                <p className="text-[11px] text-emerald-100/80">
                  Asisten Edukasi &amp; Kalkulator Poin
                </p>
              </div>
            </div>

            {/* Single Reset & Close buttons */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleReset}
                title="Reset percakapan"
                aria-label="Reset percakapan"
                className="w-8 h-8 rounded-xl flex items-center justify-center text-emerald-100 hover:text-white hover:bg-white/10 transition-colors cursor-pointer text-sm font-bold"
              >
                ↻
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Tutup chat"
                aria-label="Tutup chat"
                className="w-8 h-8 rounded-xl flex items-center justify-center text-emerald-100 hover:text-white hover:bg-white/10 transition-colors cursor-pointer text-sm font-bold"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3 bg-gradient-to-b from-emerald-50/45 to-white">
            {messages.map((msg, idx) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={idx}
                  className={`flex items-end gap-2 ${
                    isUser ? "justify-end" : "justify-start"
                  }`}
                >
                  {!isUser && (
                    <div className="w-7 h-7 rounded-full overflow-hidden bg-emerald-50 ring-1 ring-emerald-300/80 shrink-0 shadow-sm">
                      <img
                        src={MASCOT_SRC}
                        alt="EcoBot"
                        className="w-full h-full object-cover object-[50%_18%] scale-125 select-none"
                      />
                    </div>
                  )}

                  <div
                    className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-[13px] ${
                      isUser
                        ? "text-white rounded-br-sm shadow-sm"
                        : "bg-white text-slate-800 border border-emerald-100 rounded-bl-sm shadow-sm"
                    }`}
                    style={
                      isUser
                        ? {
                            background:
                              "linear-gradient(135deg, #064E3B 0%, #059669 100%)",
                          }
                        : undefined
                    }
                  >
                    {msg.imagePreviewUrl && (
                      <div className="mb-2">
                        <img
                          src={msg.imagePreviewUrl}
                          alt="Foto sampah dikirim"
                          className="rounded-xl max-h-48 w-full object-cover border border-white/20"
                        />
                      </div>
                    )}
                    {renderFormattedText(msg.content)}
                  </div>
                </div>
              );
            })}

            {/* Loading Indicator */}
            {isLoading && (
              <div className="flex items-end gap-2 justify-start">
                <div className="w-7 h-7 rounded-full overflow-hidden bg-emerald-50 ring-2 ring-emerald-400/80 shrink-0 ecobot-anim-think">
                  <img
                    src={MASCOT_SRC}
                    alt="EcoBot berpikir"
                    className="w-full h-full object-cover object-[50%_18%] scale-125 select-none"
                  />
                </div>
                <div className="bg-white border border-emerald-100 rounded-2xl rounded-bl-sm px-3.5 py-2.5 shadow-sm flex items-center gap-2.5 max-w-[82%]">
                  <span className="flex gap-1 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:-0.3s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:-0.15s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" />
                  </span>
                  <span className="text-xs text-slate-500 font-medium leading-snug">
                    EcoBot sedang mengetik...
                  </span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Horizontal Scrollable Quick Prompt Chips right above input */}
          <div className="px-3 pt-2.5 pb-1.5 bg-white border-t border-emerald-100/80 shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto ecobot-no-scrollbar">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isLoading}
                  onClick={() => sendMessage(prompt)}
                  className="shrink-0 text-[11.5px] font-medium px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200/80 hover:bg-emerald-100 hover:border-emerald-300 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          {/* Thumbnail Preview before sending */}
          {pendingImage && (
            <div className="px-3 pt-1.5 pb-0.5 bg-white flex items-center gap-2.5 shrink-0">
              <div className="relative w-16 h-16 rounded-xl overflow-hidden border border-emerald-200 shadow-sm shrink-0">
                <img
                  src={pendingImage.previewUrl}
                  alt="Pratinjau foto sampah"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setPendingImage(null)}
                  aria-label="Batalkan foto"
                  title="Batalkan foto"
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/75 text-white text-xs font-bold flex items-center justify-center hover:bg-slate-900 transition-colors cursor-pointer"
                >
                  ×
                </button>
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Foto siap dianalisis EcoBot. Tambahkan catatan atau langsung klik kirim!
              </p>
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="px-3 pb-3 pt-1.5 bg-white flex items-center gap-2 shrink-0"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageSelect}
              className="hidden"
            />
            <button
              type="button"
              disabled={isLoading}
              onClick={() => fileInputRef.current?.click()}
              title="Ambil foto atau lampirkan gambar sampah"
              aria-label="Ambil foto atau lampirkan gambar sampah"
              className="w-10 h-10 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                <circle cx="12" cy="13" r="3" />
              </svg>
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                pendingImage
                  ? "Tambah pesan (opsional)..."
                  : "Tanya pilah sampah atau kirim foto..."
              }
              disabled={isLoading}
              className="flex-1 text-[13px] px-4 py-2.5 rounded-full bg-slate-50 border border-slate-200 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:bg-white transition-colors"
            />

            <button
              type="submit"
              disabled={!canSend}
              aria-label="Kirim pesan"
              className="w-10 h-10 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0 shadow-md"
            >
              <svg
                className="w-4 h-4 text-white"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m22 2-7 20-4-9-9-4Z" />
                <path d="M22 2 11 13" />
              </svg>
            </button>
          </form>
        </div>
      )}
    </>
  );
}
