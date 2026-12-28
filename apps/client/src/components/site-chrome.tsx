'use client';

import { useState, useEffect } from 'react';
import { useTenant } from '@/contexts/tenant-context';
import { api } from '@/lib/api';
import Link from 'next/link';
import { Phone, Mail, MapPin, Menu, X, Facebook, Instagram, Twitter, Linkedin, MessageCircle, ArrowRight } from 'lucide-react';

export function SiteHeader() {
  const tenant = useTenant();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [incompleteLoan, setIncompleteLoan] = useState<{
    loanRef: string;
    principalAmount: number;
    status: string;
    missingDocs: boolean;
    isDraft?: boolean;
  } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('borrower_token');
    if (!token) {
      setIsLoggedIn(false);
      return;
    }
    setIsLoggedIn(true);

    // Check for unsaved/incomplete draft loan in localStorage first
    try {
      const draftRaw = localStorage.getItem('londofin_draft_loan');
      if (draftRaw) {
        const draft = JSON.parse(draftRaw);
        if (draft?.principal) {
          setIncompleteLoan({
            loanRef: 'DRAFT',
            principalAmount: Number(draft.principal),
            status: 'DRAFT',
            missingDocs: false,
            isDraft: true,
          });
        }
      }
    } catch {
      // ignore parse errors
    }

    api
      .get('/api/borrower/portal/dashboard', {
        headers: {
          Authorization: `Bearer ${token}`,
          'x-tenant-slug': tenant.slug,
        },
      })
      .then((res) => {
        const loan = res.data?.activeLoan;
        if (loan && ['PENDING', 'APPROVED'].includes(loan.status)) {
          const missingDocs = !loan.idDocumentS3 || !loan.payslipS3 || !loan.bankStatementS3;
          setIncompleteLoan({
            loanRef: loan.loanRef,
            principalAmount: Number(loan.principalAmount || 0),
            status: loan.status,
            missingDocs,
            isDraft: false,
          });
        }
      })
      .catch(() => {
        // Leave logged-in UI intact if API briefly unreachable
      });
  }, [tenant.slug]);

  const handleSignOut = () => {
    localStorage.removeItem('borrower_token');
    localStorage.removeItem('borrower_user');
    setIsLoggedIn(false);
    setIncompleteLoan(null);
    window.location.href = '/';
  };

  const navLinks = [
    { label: 'Home', href: '/' },
    { label: 'How It Works', href: '/#how-it-works' },
    { label: 'Why Us', href: '/#why-us' },
    { label: 'About', href: '/#about' },
    { label: 'Contact', href: '/contact' },
    { label: 'FAQ', href: '/#faq' },
  ];

  return (
    <header className="sticky top-0 z-50 w-full bg-white border-b border-gray-100 shadow-sm">
      <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2.5">
          {tenant.logoUrl ? (
            <img
              src={tenant.logoUrl}
              alt={tenant.name}
              className="h-9 w-auto object-contain"
            />
          ) : (
            <>
              <div
                className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-extrabold text-xs"
                style={{ background: tenant.primaryColor }}
              >
                {tenant.name.substring(0, 2).toUpperCase()}
              </div>
              <span className="text-[#0B1628] font-bold text-base tracking-tight">{tenant.name}</span>
            </>
          )}
        </Link>

        {/* Nav Links */}
        <nav className="hidden md:flex items-center gap-6">
          {navLinks.map((l) => (
            <Link
              key={l.label}
              href={l.href}
              className="text-sm font-semibold text-gray-500 hover:text-gray-900 transition-colors"
            >
              {l.label}
            </Link>
          ))}
        </nav>

        {/* CTA */}
        <div className="hidden md:flex items-center gap-3">
          {isLoggedIn ? (
            <>
              <Link href="/account">
                <button
                  className="px-4 py-2 rounded-full text-white text-xs font-bold uppercase tracking-wider transition-all hover:brightness-110 active:scale-95"
                  style={{ background: tenant.primaryColor }}
                >
                  My Account
                </button>
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-3 py-2 rounded-full border border-gray-200 text-xs font-semibold text-gray-600 hover:text-gray-900"
              >
                Sign Out
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="text-xs font-bold uppercase tracking-wider text-gray-500 hover:text-[#0B1628] transition-colors mr-2">
                Sign In
              </Link>
              <Link href="/apply">
                <button
                  className="px-5 py-2.5 rounded-full text-white text-xs font-bold uppercase tracking-widest transition-all hover:brightness-110 active:scale-95"
                  style={{ background: tenant.primaryColor }}
                >
                  Apply Now
                </button>
              </Link>
            </>
          )}
        </div>

        {/* Mobile Hamburger Button */}
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="md:hidden p-2 text-gray-500 hover:text-gray-900 focus:outline-none"
        >
          {mobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {/* Incomplete / In-Progress Application Banner for Logged-In Clients */}
      {isLoggedIn && incompleteLoan && (
        <div className="w-full bg-[#111111] text-white border-t border-white/10">
          <div className="max-w-6xl mx-auto px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0" />
              <span>
                <strong>
                  {incompleteLoan.isDraft
                    ? 'Incomplete Loan Application (Saved Draft):'
                    : `Incomplete Loan Application (${incompleteLoan.loanRef}):`}
                </strong>{' '}
                R {incompleteLoan.principalAmount.toLocaleString('en-ZA')} —{' '}
                {incompleteLoan.isDraft
                  ? 'Your progress is saved. Continue where you left off'
                  : incompleteLoan.status === 'APPROVED'
                  ? 'Approved on credit review — awaiting final signature & disbursement'
                  : incompleteLoan.missingDocs
                  ? 'Awaiting required FICA & income documents'
                  : 'Submitted & under credit review'}
              </span>
            </div>
            <Link
              href={incompleteLoan.isDraft ? '/apply' : '/account'}
              className="inline-flex items-center gap-1 font-bold underline hover:opacity-80"
            >
              {incompleteLoan.isDraft ? 'Resume Application' : 'Continue in My Account'} <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      )}

      {/* Mobile Menu Dropdown */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-white border-t border-gray-100 py-4 px-6 space-y-4 shadow-lg animate-fade-in">
          <nav className="flex flex-col gap-3.5">
            {navLinks.map((l) => (
              <Link
                key={l.label}
                href={l.href}
                onClick={() => setMobileMenuOpen(false)}
                className="text-sm font-bold text-gray-500 hover:text-gray-900 transition-colors"
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="h-px bg-gray-100 my-3" />
          <div className="flex flex-col gap-2.5">
            {isLoggedIn ? (
              <>
                <Link href="/account" onClick={() => setMobileMenuOpen(false)}>
                  <button
                    className="w-full py-3 rounded-full text-white text-xs font-bold uppercase tracking-widest transition-all"
                    style={{ background: tenant.primaryColor }}
                  >
                    My Account
                  </button>
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full py-2.5 rounded-full border border-gray-200 text-xs font-semibold text-gray-600"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <>
                <Link href="/login" onClick={() => setMobileMenuOpen(false)} className="text-center text-xs font-bold uppercase tracking-wider text-gray-500 hover:text-[#0B1628] py-2">
                  Sign In
                </Link>
                <Link href="/apply" onClick={() => setMobileMenuOpen(false)}>
                  <button
                    className="w-full py-3 rounded-full text-white text-xs font-bold uppercase tracking-widest transition-all"
                    style={{ background: tenant.primaryColor }}
                  >
                    Apply Now
                  </button>
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

export function SiteFooter() {
  const tenant = useTenant();
  const year = new Date().getFullYear();
  const contact = (tenant.landingPageConfig?.contact || {
    phone: '0800 123 456',
    email: 'info@londofin.co.za',
    address: 'Johannesburg, South Africa'
  }) as any;

  const facebookUrl = contact.facebook ? (contact.facebook.startsWith('http') ? contact.facebook : `https://${contact.facebook}`) : null;
  const instagramUrl = contact.instagram ? (contact.instagram.startsWith('http') ? contact.instagram : `https://${contact.instagram}`) : null;
  const twitterUrl = contact.twitter ? (contact.twitter.startsWith('http') ? contact.twitter : `https://${contact.twitter}`) : null;
  const linkedinUrl = contact.linkedin ? (contact.linkedin.startsWith('http') ? contact.linkedin : `https://${contact.linkedin}`) : null;
  const whatsappUrl = contact.whatsapp ? `https://wa.me/${contact.whatsapp.replace(/[\s\+\-]/g, '')}` : null;

  return (
    <footer id="contact" style={{ background: '#0B1628' }} className="text-gray-400">
      <div className="max-w-6xl mx-auto px-6 py-14 grid grid-cols-1 md:grid-cols-3 gap-10">
        {/* Brand Column */}
        <div>
          {tenant.logoUrl ? (
            <img
              src={tenant.logoUrl}
              alt={tenant.name}
              className="h-9 w-auto object-contain mb-4"
            />
          ) : (
            <div className="flex items-center gap-2.5 mb-4">
              <div
                className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-extrabold text-xs"
                style={{ background: tenant.primaryColor }}
              >
                {tenant.name.substring(0, 2).toUpperCase()}
              </div>
              <span className="text-white font-bold text-base">{tenant.name}</span>
            </div>
          )}
          <p className="text-sm leading-relaxed mb-5" style={{ color: '#7b8ba6' }}>
            We are helping individuals and small businesses move forward with dignity, confidence, and financial stability.
          </p>
          <div className="space-y-1 text-xs" style={{ color: '#7b8ba6' }}>
            <div><span className="font-semibold text-gray-300">Monday - Friday:</span> 8am - 5pm</div>
            <div><span className="font-semibold text-gray-300">Saturday:</span> 8am - 1pm</div>
          </div>
          <div className="flex gap-3 mt-4 flex-wrap">
            <a href={`tel:${contact.phone}`} className="w-8 h-8 rounded-full border border-gray-600 flex items-center justify-center text-gray-400 hover:text-white hover:border-gray-400 transition-colors" title={contact.phone}>
              <Phone size={13} />
            </a>
            <a href={`mailto:${contact.email}`} className="w-8 h-8 rounded-full border border-gray-600 flex items-center justify-center text-gray-400 hover:text-white hover:border-gray-400 transition-colors" title={contact.email}>
              <Mail size={13} />
            </a>
            {whatsappUrl && (
              <a href={whatsappUrl} target="_blank" rel="noreferrer" className="w-8 h-8 rounded-full border border-gray-600 flex items-center justify-center text-emerald-500 hover:text-emerald-400 hover:border-emerald-400 transition-colors" title="WhatsApp Chat">
                <MessageCircle size={13} />
              </a>
            )}
            {facebookUrl && (
              <a href={facebookUrl} target="_blank" rel="noreferrer" className="w-8 h-8 rounded-full border border-gray-600 flex items-center justify-center text-blue-500 hover:text-blue-400 hover:border-blue-400 transition-colors" title="Facebook Page">
                <Facebook size={13} />
              </a>
            )}
            {instagramUrl && (
              <a href={instagramUrl} target="_blank" rel="noreferrer" className="w-8 h-8 rounded-full border border-gray-600 flex items-center justify-center text-pink-500 hover:text-pink-400 hover:border-pink-400 transition-colors" title="Instagram Profile">
                <Instagram size={13} />
              </a>
            )}
            {twitterUrl && (
              <a href={twitterUrl} target="_blank" rel="noreferrer" className="w-8 h-8 rounded-full border border-gray-600 flex items-center justify-center text-gray-300 hover:text-white hover:border-white transition-colors" title="Twitter/X Profile">
                <Twitter size={13} />
              </a>
            )}
            {linkedinUrl && (
              <a href={linkedinUrl} target="_blank" rel="noreferrer" className="w-8 h-8 rounded-full border border-gray-600 flex items-center justify-center text-sky-500 hover:text-sky-400 hover:border-sky-400 transition-colors" title="LinkedIn Page">
                <Linkedin size={13} />
              </a>
            )}
          </div>
        </div>

        {/* Quick Links */}
        <div>
          <h4 className="text-white font-bold text-sm mb-4 italic">Quick Links</h4>
          <div className="space-y-2.5">
            {[
              { label: 'Apply Now', href: '/apply' },
              { label: 'How it works', href: '/#how-it-works' },
              { label: 'FAQs', href: '/#faq' },
              { label: 'Contact Us', href: '/contact' },
              { label: 'About Us', href: '/#about' },
            ].map((link) => (
              <Link
                key={link.label}
                href={link.href}
                className="block text-sm hover:text-white transition-colors"
                style={{ color: tenant.primaryColor }}
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>

        {/* Regulatory & Legal */}
        <div>
          <h4 className="text-white font-bold text-sm mb-4 italic">Regulatory & Legal</h4>
          <p className="text-xs mb-4" style={{ color: '#7b8ba6' }}>
            {tenant.name} (Pty) Ltd is a company duly incorporated and registered under the laws of South Africa.
          </p>
          <div className="space-y-3">
            <div className="rounded-lg p-3" style={{ background: '#111D32', border: '1px solid #1a2a42' }}>
              <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: '#5a6b82' }}>Company Registration</div>
              <div className="text-white font-bold text-xs font-mono">2025/896219/07</div>
            </div>
            <div className="rounded-lg p-3" style={{ background: '#111D32', border: '1px solid #1a2a42' }}>
              <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: '#5a6b82' }}>NCR Registration</div>
              <div className="text-white font-bold text-xs font-mono">{tenant.ncrNumber || 'NCRCP21572'}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Copyright Bar */}
      <div className="border-t" style={{ borderColor: '#1a2a42' }}>
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <p className="text-xs" style={{ color: '#5a6b82' }}>
            © {year} {tenant.name} (Pty) Ltd. All Rights Reserved.
          </p>
          <div className="flex gap-6">
            <a href="#" className="text-xs hover:text-white transition-colors" style={{ color: '#5a6b82' }}>Terms and Conditions</a>
            <a href="#" className="text-xs hover:text-white transition-colors" style={{ color: '#5a6b82' }}>Privacy Policy</a>
          </div>
        </div>
      </div>
    </footer>
  );
}
