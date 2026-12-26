'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { HelpCircle, X, Search, BookOpen, Compass, FileText, ArrowRight, Send } from 'lucide-react';
import { HELP_ARTICLES, PRODUCT_TOUR_STEPS, searchHelpDesk, HelpAnswer } from '@/lib/help-manual';

interface HelpCenterButtonProps {
  portalId?: 'admin' | 'superadmin' | 'partner' | 'agent';
}

export function HelpCenterButton({ portalId = 'admin' }: HelpCenterButtonProps) {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'ask' | 'browse'>('ask');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<HelpAnswer | null>(null);
  const [browseQuery, setBrowseQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [tourStep, setTourStep] = useState<number | null>(null);

  const tourKey = `yla_tour_seen_${portalId}`;
  const tourSteps = PRODUCT_TOUR_STEPS.admin;

  useEffect(() => {
    setMounted(true);
    try {
      if (!localStorage.getItem(tourKey)) {
        setTourStep(0);
      }
    } catch {
      // Ignore storage errors
    }
  }, [tourKey]);

  const dismissTour = () => {
    setTourStep(null);
    try {
      localStorage.setItem(tourKey, '1');
    } catch {
      // Ignore
    }
  };

  const replayTour = () => {
    setOpen(false);
    setTourStep(0);
  };

  const handleAsk = (q?: string) => {
    const text = (q ?? question).trim();
    if (!text) return;
    setQuestion(text);
    setAnswer(searchHelpDesk(text));
    setTab('ask');
  };

  const categories = ['All', ...Array.from(new Set(HELP_ARTICLES.map((a) => a.category)))];
  const filteredArticles = HELP_ARTICLES.filter((a) => {
    const matchCat = selectedCategory === 'All' || a.category === selectedCategory;
    const matchQ =
      !browseQuery.trim() ||
      a.title.toLowerCase().includes(browseQuery.toLowerCase()) ||
      a.summary.toLowerCase().includes(browseQuery.toLowerCase());
    return matchCat && matchQ;
  });

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-[#111111] transition hover:bg-[#FAF9F7]"
        aria-label="Open Help Desk"
      >
        <HelpCircle className="h-3.5 w-3.5" />
        <span>Help</span>
      </button>

      {/* CRITICAL Pillar 07 Rule: Render Drawer & Tour via createPortal(..., document.body) */}
      {mounted &&
        open &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex justify-end bg-black/40 backdrop-blur-sm">
            <div className="flex h-full w-full max-w-md flex-col bg-white text-[#111111] shadow-2xl border-l border-neutral-200">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4 bg-[#FAF9F7]">
                <div>
                  <h2 className="text-sm font-semibold tracking-tight">System Help Desk</h2>
                  <p className="text-xs text-neutral-500">100% local · instant answers &amp; manual</p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-full p-1.5 text-neutral-500 hover:bg-neutral-200 hover:text-[#111111]"
                  aria-label="Close Help Desk"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Tabs */}
              <div className="flex border-b border-neutral-200 px-5 pt-2 gap-4 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setTab('ask')}
                  className={`pb-2.5 border-b-2 transition ${
                    tab === 'ask' ? 'border-[#111111] text-[#111111]' : 'border-transparent text-neutral-500'
                  }`}
                >
                  Ask Assistant
                </button>
                <button
                  type="button"
                  onClick={() => setTab('browse')}
                  className={`pb-2.5 border-b-2 transition inline-flex items-center gap-1.5 ${
                    tab === 'browse' ? 'border-[#111111] text-[#111111]' : 'border-transparent text-neutral-500'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Browse Manual
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {tab === 'ask' ? (
                  <>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleAsk();
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        placeholder="Ask about loans, L700v2, Stripe, domains..."
                        className="flex-1 rounded-lg border border-neutral-300 bg-[#FAF9F7] px-3 py-2 text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-[#111111] px-3 py-2 text-xs font-medium text-white hover:bg-neutral-800"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </form>

                    {!answer ? (
                      <div className="space-y-2">
                        <p className="text-[11px] uppercase tracking-wider text-neutral-500">Quick Questions</p>
                        {[
                          'How do I originate an NCA-compliant loan?',
                          'How do DebiCheck, Stripe & CSV batches work?',
                          'How do custom domains work for tenants?',
                          'How do I export Form 39, Form 40 & L700v2?',
                        ].map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            onClick={() => handleAsk(prompt)}
                            className="block w-full rounded-lg border border-neutral-200 bg-[#FAF9F7] px-3 py-2.5 text-left text-xs text-[#111111] hover:border-[#111111] transition"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-4 rounded-xl border border-neutral-200 bg-[#FAF9F7] p-4">
                        <div>
                          <span className="text-[10px] uppercase tracking-wider text-neutral-500">
                            {answer.article.category}
                          </span>
                          <h3 className="mt-0.5 text-sm font-semibold">{answer.article.title}</h3>
                          <p className="mt-1 text-xs text-neutral-600">{answer.article.summary}</p>
                        </div>

                        <ol className="list-decimal space-y-1.5 pl-4 text-xs text-neutral-800">
                          {answer.article.steps.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ol>

                        {answer.article.troubleshooting && (
                          <div className="rounded-lg border border-neutral-300 bg-white p-3 text-xs text-neutral-700">
                            <span className="font-semibold text-[#111111]">Troubleshooting: </span>
                            {answer.article.troubleshooting}
                          </div>
                        )}

                        {answer.article.screenLink && (
                          <Link
                            href={answer.article.screenLink.href}
                            onClick={() => setOpen(false)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#111111] px-3 py-2 text-xs font-medium text-white hover:bg-neutral-800"
                          >
                            {answer.article.screenLink.label}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        )}

                        <div className="pt-2 border-t border-neutral-200 space-y-1.5">
                          <p className="text-[10px] uppercase tracking-wider text-neutral-500">Follow-up</p>
                          <div className="flex flex-wrap gap-1.5">
                            {answer.article.followUps.map((f) => (
                              <button
                                key={f}
                                type="button"
                                onClick={() => handleAsk(f)}
                                className="rounded-full border border-neutral-300 bg-white px-2.5 py-1 text-[11px] text-[#111111] hover:border-[#111111]"
                              >
                                {f}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-3">
                    <div className="relative">
                      <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-neutral-400" />
                      <input
                        type="text"
                        value={browseQuery}
                        onChange={(e) => setBrowseQuery(e.target.value)}
                        placeholder="Filter manual topics..."
                        className="w-full rounded-lg border border-neutral-300 bg-[#FAF9F7] pl-8 pr-3 py-2 text-xs focus:border-[#111111] focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {categories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setSelectedCategory(cat)}
                          className={`rounded-full px-2.5 py-1 text-[11px] border transition ${
                            selectedCategory === cat
                              ? 'bg-[#111111] text-white border-[#111111]'
                              : 'bg-white text-neutral-600 border-neutral-300 hover:border-[#111111]'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                    <div className="space-y-2">
                      {filteredArticles.map((art) => (
                        <button
                          key={art.id}
                          type="button"
                          onClick={() => {
                            setAnswer({ article: art, confidence: 1, related: [] });
                            setTab('ask');
                          }}
                          className="block w-full rounded-lg border border-neutral-200 bg-[#FAF9F7] p-3 text-left hover:border-[#111111] transition"
                        >
                          <div className="text-[10px] uppercase tracking-wider text-neutral-500">{art.category}</div>
                          <div className="text-xs font-semibold text-[#111111] mt-0.5">{art.title}</div>
                          <div className="text-[11px] text-neutral-600 mt-1">{art.summary}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="flex items-center justify-between border-t border-neutral-200 bg-[#FAF9F7] px-5 py-3 text-xs">
                <button
                  type="button"
                  onClick={replayTour}
                  className="inline-flex items-center gap-1.5 text-neutral-700 hover:text-[#111111] font-medium"
                >
                  <Compass className="h-3.5 w-3.5" />
                  Replay Tour
                </button>
                <a
                  href="/docs/System-Manual.pdf"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 font-medium text-[#111111] hover:border-[#111111]"
                >
                  <FileText className="h-3.5 w-3.5" />
                  PDF Manual
                </a>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* First-Time Interactive Product Tour Card (also portaled to document.body) */}
      {mounted &&
        tourStep !== null &&
        tourSteps[tourStep] &&
        createPortal(
          <div className="fixed bottom-6 right-6 z-[9998] w-80 rounded-2xl border border-neutral-300 bg-white p-5 text-[#111111] shadow-2xl">
            <div className="flex items-center justify-between text-[11px] text-neutral-500">
              <span>
                Quick Tour · {tourStep + 1} of {tourSteps.length}
              </span>
              <button type="button" onClick={dismissTour} className="hover:text-[#111111]">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <h3 className="mt-2 text-sm font-semibold">{tourSteps[tourStep].title}</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">{tourSteps[tourStep].body}</p>
            <div className="mt-4 flex items-center justify-between">
              <button
                type="button"
                onClick={dismissTour}
                className="text-xs text-neutral-500 hover:text-[#111111]"
              >
                Skip
              </button>
              {tourStep < tourSteps.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setTourStep(tourStep + 1)}
                  className="rounded-lg bg-[#111111] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
                >
                  Next
                </button>
              ) : (
                <button
                  type="button"
                  onClick={dismissTour}
                  className="rounded-lg bg-[#111111] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
                >
                  Got it
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
