'use client';

import { useState } from 'react';
import { useTenant } from '@/contexts/tenant-context';
import { api } from '@/lib/api';
import toast from 'react-hot-toast';
import { SiteHeader, SiteFooter } from '@/components/site-chrome';
import {
  Mail, Phone, Clock, MessageSquare, ShieldCheck, MapPin,
  Send, CheckCircle, ArrowLeft, Facebook
} from 'lucide-react';
import Link from 'next/link';

export default function ContactPage() {
  const tenant = useTenant();
  const primaryColor = tenant.primaryColor || '#6C5CE7';
  
  const contact = (tenant.landingPageConfig?.contact || {
    phone: '0800 999 888',
    email: 'support@londolanifinancial.co.za',
    address: 'Cape Town, South Africa',
    whatsapp: '',
    facebook: '',
    instagram: '',
    twitter: '',
    linkedin: ''
  }) as Record<string, any>;

  // Form State
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !message) return;

    setIsSubmitting(true);
    try {
      await api.post('/api/public/contact', {
        fullName: email.split('@')[0] || 'Client Inquiry',
        email: email.trim(),
        companyName: tenant.name,
        message: message.trim(),
        submissionType: 'CLIENT_INQUIRY',
      });
      setIsSubmitted(true);
      setEmail('');
      setMessage('');
      toast.success('Message received! Our support team will respond shortly.');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not send your message. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen flex flex-col bg-[#FAF9F6]">
      <SiteHeader />

      {/* Main Container */}
      <div className="flex-grow max-w-6xl w-full mx-auto px-6 py-16 md:py-24 space-y-16">
        
        {/* Page Header */}
        <div className="text-center space-y-4 max-w-xl mx-auto">
          <Link href="/" className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-gray-400 hover:text-gray-600 transition-colors mb-2">
            <ArrowLeft size={14} />
            <span>Back to Home</span>
          </Link>
          <h1 className="text-4xl sm:text-5xl font-black text-[#0B1628]">
            Let's <span style={{ color: primaryColor }}>Connect.</span>
          </h1>
          <p className="text-gray-500 text-sm sm:text-base leading-relaxed">
            Have a question or need assistance? Our team is here to help you navigate your financial journey.
          </p>
        </div>

        {/* Contact Info and Form Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          
          {/* Left Column: Contact Cards */}
          <div className="lg:col-span-7 space-y-6">
            
            {/* Email Card */}
            <div className="bg-white rounded-2xl border border-gray-100 p-6 flex items-start gap-5 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <Mail size={24} />
              </div>
              <div className="space-y-1">
                <div className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Email Us Directly</div>
                <a href={`mailto:${contact.email}`} className="text-lg sm:text-xl font-extrabold text-[#0B1628] block hover:underline break-all">
                  {contact.email}
                </a>
                <div className="text-xs text-gray-400 font-semibold flex items-center gap-1.5 pt-0.5">
                  <span>We respond within 24 hours</span>
                  <span style={{ color: primaryColor }}>→</span>
                </div>
              </div>
            </div>

            {/* Sub-cards Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {/* WhatsApp Card */}
              <div className="bg-white rounded-2xl border border-gray-100 p-6 flex items-start gap-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <MessageSquare size={20} />
                </div>
                <div className="space-y-0.5">
                  <div className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">WhatsApp</div>
                  {contact.whatsapp ? (
                    <a
                      href={`https://wa.me/${contact.whatsapp.replace(/[\s\+\-]/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm font-extrabold text-[#0B1628] hover:underline block"
                    >
                      {contact.whatsapp}
                    </a>
                  ) : (
                    <div className="text-sm font-extrabold text-[#0B1628]">068 000 8661</div>
                  )}
                </div>
              </div>

              {/* Phone Card */}
              <div className="bg-white rounded-2xl border border-gray-100 p-6 flex items-start gap-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="w-12 h-12 rounded-xl bg-violet-50 text-[#6C5CE7] flex items-center justify-center shrink-0"
                     style={{ color: primaryColor, background: `${primaryColor}0C` }}>
                  <Phone size={20} />
                </div>
                <div className="space-y-0.5">
                  <div className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">Phone</div>
                  <a href={`tel:${contact.phone}`} className="text-sm font-extrabold text-[#0B1628] hover:underline">
                    {contact.phone}
                  </a>
                </div>
              </div>
            </div>

            {/* Facebook Card */}
            <div className="bg-white rounded-2xl border border-gray-100 p-6 flex items-start gap-5 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Facebook size={20} />
              </div>
              <div className="space-y-0.5">
                <div className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">Facebook</div>
                <a
                  href={contact.facebook ? (contact.facebook.startsWith('http') ? contact.facebook : `https://${contact.facebook}`) : `https://fb.com/${tenant.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm font-extrabold text-[#0B1628] hover:underline block"
                >
                  {contact.facebook || `fb.com/${tenant.slug}`}
                </a>
              </div>
            </div>

            {/* Hours Card */}
            <div className="bg-white rounded-2xl border border-gray-100 p-6 flex items-start gap-5 shadow-sm hover:shadow-md transition-shadow">
              <div className="w-14 h-14 rounded-2xl bg-slate-50 text-slate-600 flex items-center justify-center shrink-0">
                <Clock size={24} />
              </div>
              <div className="flex-grow grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <h4 className="text-base font-extrabold text-[#0B1628]">Our Hours</h4>
                  <p className="text-xs text-gray-400 font-medium">When we're available to help.</p>
                </div>
                <div className="space-y-1.5 text-xs text-gray-500 font-semibold">
                  <div className="flex justify-between">
                    <span>Mon - Fri:</span>
                    <span className="text-[#0B1628]">08:00 - 17:00</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Sat:</span>
                    <span className="text-[#0B1628]">08:00 - 13:00</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Sun:</span>
                    <span className="text-red-500 font-bold">Closed</span>
                  </div>
                </div>
              </div>
            </div>

          </div>

          {/* Right Column: Send Message Form */}
          <div className="lg:col-span-5">
            <div className="bg-white rounded-3xl border border-gray-100 p-8 shadow-md">
              <h3 className="text-lg font-extrabold text-[#0B1628] mb-6">Send a Quick Message</h3>
              
              {isSubmitted ? (
                <div className="text-center py-8 space-y-4 animate-fade-in">
                  <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-500 flex items-center justify-center mx-auto">
                    <CheckCircle size={32} />
                  </div>
                  <div className="space-y-1">
                    <h4 className="font-bold text-[#0B1628]">Message Sent!</h4>
                    <p className="text-xs text-gray-500 max-w-[220px] mx-auto leading-relaxed">
                      Thank you for reaching out. A consultant will review your query and reply shortly.
                    </p>
                  </div>
                  <button
                    onClick={() => setIsSubmitted(false)}
                    className="text-xs font-bold uppercase tracking-wider text-gray-400 hover:text-gray-600 transition-colors pt-2"
                  >
                    Send another message
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  {/* Email Input */}
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Your Email</label>
                    <input
                      type="email"
                      required
                      placeholder="name@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 text-xs focus:ring-1 focus:outline-none focus:border-gray-400 bg-gray-50/50"
                    />
                  </div>

                  {/* Message Input */}
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Message</label>
                    <textarea
                      required
                      rows={4}
                      placeholder="How can we help?"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 text-xs focus:ring-1 focus:outline-none focus:border-gray-400 bg-gray-50/50 resize-none"
                    />
                  </div>

                  {/* Send Button */}
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full py-4 rounded-xl text-white font-bold text-xs uppercase tracking-widest shadow-md transition-all hover:brightness-105 active:scale-95 flex items-center justify-center gap-2"
                    style={{ backgroundColor: primaryColor }}
                  >
                    <span>{isSubmitting ? 'Sending...' : 'Send Now'}</span>
                    <Send size={12} />
                  </button>

                  <div className="text-[10px] text-gray-400 font-medium text-center leading-relaxed">
                    By clicking send, you agree to our privacy policy.
                  </div>
                </form>
              )}
            </div>
          </div>

        </div>

        {/* Styled Interactive Map Section */}
        <div className="bg-white rounded-3xl border border-gray-100 p-6 md:p-8 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: primaryColor }}>
                — VISIT US —
              </span>
              <h3 className="text-xl font-extrabold text-[#0B1628]">Our Location</h3>
              <p className="text-xs text-gray-400 font-medium flex items-center gap-1">
                <MapPin size={12} style={{ color: primaryColor }} />
                <span>{contact.address}</span>
              </p>
            </div>
            
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(contact.address)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-bold uppercase tracking-widest text-white transition-all hover:brightness-105 self-start sm:self-auto"
              style={{ backgroundColor: primaryColor }}
            >
              <span>Open in Google Maps</span>
              <MapPin size={14} />
            </a>
          </div>

          {/* Grayscale/Contrast Styled OpenStreetMap Iframe Container */}
          <div className="relative rounded-2xl overflow-hidden shadow-inner border border-gray-100 h-[380px] w-full bg-slate-100 group">
            <iframe
              src={`https://maps.google.com/maps?q=${encodeURIComponent(contact.address)}&t=&z=14&ie=UTF8&iwloc=&output=embed`}
              className="absolute inset-0 w-full h-full border-0 grayscale contrast-125 brightness-95 opacity-90 group-hover:grayscale-0 group-hover:opacity-100 transition-all duration-700"
              title="Office Location Map"
            />
          </div>
        </div>

      </div>

      <SiteFooter />
    </main>
  );
}
