"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Maximize2,
  Minimize2,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { AiAnalyticsResponse } from "@/lib/aiAnalytics";
import { AiChatVisualCard } from "./AiChatVisualCard";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text?: string;
  response?: AiAnalyticsResponse;
  error?: string;
}

const STARTER_PROMPTS = [
  "Show division-wise revenue split as a pie chart",
  "Month-on-month billed vs collected graph for April to October 2026",
  "Show total doctor payouts by surgeon",
  "Top 10 parties by unified ledger closing balance",
  "Top 10 institutes by pending dues",
  "How many doctors performed REGENETEN or ANKLE cases and in what quantity?",
  "Top 20 doctors in Arthroscopy by sales value",
  "Show zone-wise closing dues from Tally as a pie chart",
  "Which parties have the biggest mismatch between Tally and Daily Sales?",
];

interface AiAnalyticsDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function AiAnalyticsDrawer({ open, onClose }: AiAnalyticsDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const askQuestion = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: q,
    };

    const history = messages.map((m) => ({
      role: m.role,
      text: m.role === "user" ? m.text || "" : m.response?.answer || m.error || "",
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/ai-analytics", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, history }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to query EMSURG AI");
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          response: data as AiAnalyticsResponse,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          error: err instanceof Error ? err.message : "Failed to analyze CRM data",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/55 backdrop-blur-xs no-print">
      <div className="hidden sm:block flex-1" onClick={onClose} />
      <div
        className={`bg-slate-50 flex flex-col shadow-2xl border-l border-slate-200 transition-all duration-200 h-[100dvh] ${
          fullScreen ? "w-full fixed inset-0" : "w-full sm:max-w-4xl"
        }`}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-slate-900 text-white flex items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold tracking-tight truncate">Ask EMSURG AI</h2>
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-teal-500/20 border border-teal-400/30 text-[10px] font-semibold text-teal-200 whitespace-nowrap">
                  Live Supabase Analytics
                </span>
              </div>
              <p className="text-xs text-slate-300 truncate">
                Surgical revenue, dues, payouts, divisions & ledgers
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                title="Clear chat"
                className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Clear</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setFullScreen((f) => !f)}
              title={fullScreen ? "Exit full screen" : "Expand to full screen"}
              className="hidden sm:inline-flex min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              {fullScreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              aria-label="Close AI drawer"
              onClick={onClose}
              title="Close (Esc)"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Messages / Empty State */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4 sm:space-y-5">
          {messages.length === 0 ? (
            <div className="max-w-2xl mx-auto py-8 space-y-6">
              <div className="text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-teal-600/10 text-teal-700 flex items-center justify-center mx-auto">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-slate-900">
                  Instant Charts, KPIs & Tables from Live CRM Data
                </h3>
                <p className="text-xs text-slate-500">
                  Every number, ranking, and ₹ total is computed directly from Supabase records—never estimated.
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Quick Starter Prompts
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => askQuestion(prompt)}
                      className="text-left px-4 py-3 rounded-xl bg-white border border-slate-200 hover:border-teal-500 hover:bg-teal-50/40 text-xs font-semibold text-slate-800 transition-all flex items-center justify-between gap-3 shadow-2xs cursor-pointer"
                    >
                      <span>{prompt}</span>
                      <Send className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) =>
              msg.role === "user" ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-xl px-4 py-2.5 rounded-2xl rounded-tr-sm bg-slate-900 text-white text-sm font-medium shadow-xs">
                    {msg.text}
                  </div>
                </div>
              ) : msg.error ? (
                <div
                  key={msg.id}
                  className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800"
                >
                  {msg.error}
                </div>
              ) : msg.response ? (
                <AiChatVisualCard
                  key={msg.id}
                  response={msg.response}
                  onFollowUp={(q) => askQuestion(q)}
                />
              ) : null
            )
          )}

          {loading && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-3 text-xs font-semibold text-slate-600">
              <div className="w-4 h-4 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
              Querying Supabase & generating interactive visualization...
            </div>
          )}
        </div>

        {/* Bottom Prompt Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            askQuestion(input);
          }}
          className="p-3 sm:p-4 bg-white border-t border-slate-200 shrink-0"
        >
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Ask anything, e.g. "Top 10 institutes by pending dues"...'
              className="flex-1 min-h-[44px] h-11 px-3.5 sm:px-4 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="min-h-[44px] h-11 px-4 sm:px-5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Ask AI</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
