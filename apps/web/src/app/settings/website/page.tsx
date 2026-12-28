'use client';

import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Field, inputStyle, Btn } from '@/components/ui/StatCard';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Layout, Palette, Phone, Mail, MapPin, Eye, Save, Sparkles,
  Image as ImageIcon, UploadCloud, ShieldAlert, BadgeHelp, Plus, Trash2,
  Percent, Calendar, HelpCircle, MessageCircle, Facebook, Instagram, Twitter, Linkedin
} from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface FAQ {
  q: string;
  a: string;
}

interface WebsiteConfig {
  hero: {
    title: string;
    subtitle: string;
    ctaText: string;
    heroImageUrl: string | null;
  };
  features: { title: string; desc: string }[];
  contact: {
    phone: string;
    email: string;
    address: string;
    whatsapp?: string;
    facebook?: string;
    instagram?: string;
    twitter?: string;
    linkedin?: string;
    fraudAlertText?: string;
  };
  rates?: {
    minTermDays: number;
    maxTermDays: number;
    minApr: number;
    maxApr: number;
    exampleAmount: number;
    exampleTermDays: number;
    exampleDailyInterest: number;
    exampleInitiationFee: number;
    exampleServiceFee: number;
  };
  faqs?: FAQ[];
}

export default function WebsiteSettingsPage() {
  const queryClient = useQueryClient();
  const [logoUrl, setLogoUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#6C5CE7');
  
  // Customizer state
  const [heroTitle, setHeroTitle] = useState('Get first loan online in just 15 minutes!');
  const [heroSubtitle, setHeroSubtitle] = useState('Quick, digital loan applications with transparent rates. No hidden fees.');
  const [heroCta, setHeroCta] = useState('Apply Online Now →');
  const [heroImage, setHeroImage] = useState<string | null>(null);

  // Features list
  const [features, setFeatures] = useState<{ title: string; desc: string }[]>([
    { title: 'Complete Transparency', desc: 'Once you have accepted the loan conditions, the total repayment cost is always visible.' },
    { title: 'Data Privacy', desc: 'We guarantee absolute confidentiality and full protection of your personal and credit data.' },
    { title: 'Simple & Quick Solution', desc: 'Our application process is quick and easy and can be completed from the comfort of your home.' }
  ]);

  // Contact info & socials
  const [phone, setPhone] = useState('0800 999 888');
  const [email, setEmail] = useState('support@londolanifinancial.co.za');
  const [address, setAddress] = useState('Cape Town, South Africa');
  const [whatsapp, setWhatsapp] = useState('068 000 8661');
  const [facebook, setFacebook] = useState('fb.com/Londolani');
  const [instagram, setInstagram] = useState('');
  const [twitter, setTwitter] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [fraudAlertText, setFraudAlertText] = useState('Londolani Financial Services only communicates via official channels and will never request third-party payments or personal info via unofficial numbers.');

  // Rates & worked example parameters
  const [minTermDays, setMinTermDays] = useState(62);
  const [maxTermDays, setMaxTermDays] = useState(120);
  const [minApr, setMinApr] = useState(24.78);
  const [maxApr, setMaxApr] = useState(60.00);
  const [exampleAmount, setExampleAmount] = useState(2000);
  const [exampleTermDays, setExampleTermDays] = useState(91);
  const [exampleDailyInterest, setExampleDailyInterest] = useState(0.15);
  const [exampleInitiationFee, setExampleInitiationFee] = useState(265);
  const [exampleServiceFee, setExampleServiceFee] = useState(69);

  // FAQs
  const [faqs, setFaqs] = useState<FAQ[]>([
    { q: 'What are the requirements to apply?', a: 'You need to be a South African citizen, 18 years or older, have a valid South African ID, an active bank account, and be currently employed with a regular income.' },
    { q: 'How quickly will I receive the funds?', a: 'Once your application is approved and your DebiCheck mandate is authenticated, funds are typically deposited into your bank account within 24-48 hours via EFT.' }
  ]);

  // Upload progress states
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingHero, setUploadingHero] = useState(false);

  const getHeaders = () => {
    const token = localStorage.getItem('lm_token');
    return { Authorization: `Bearer ${token}` };
  };

  // Fetch settings
  const { data: tenant, isLoading } = useQuery({
    queryKey: ['tenant-settings'],
    queryFn: async () => {
      const res = await axios.get(`${API_URL}/api/tenant-settings`, { headers: getHeaders() });
      return res.data;
    }
  });

  // Sync state with fetched settings
  useEffect(() => {
    if (tenant) {
      setLogoUrl(tenant.logo_url || '');
      setPrimaryColor(tenant.primary_color || '#6C5CE7');
      
      const config = (tenant.landing_page_config || {}) as Partial<WebsiteConfig>;
      if (config.hero) {
        setHeroTitle(config.hero.title || '');
        setHeroSubtitle(config.hero.subtitle || '');
        setHeroCta(config.hero.ctaText || 'Apply Online Now →');
        setHeroImage(config.hero.heroImageUrl || null);
      }
      if (config.features && config.features.length > 0) {
        setFeatures(config.features);
      }
      if (config.contact) {
        setPhone(config.contact.phone || '');
        setEmail(config.contact.email || '');
        setAddress(config.contact.address || '');
        setWhatsapp(config.contact.whatsapp || '');
        setFacebook(config.contact.facebook || '');
        setInstagram(config.contact.instagram || '');
        setTwitter(config.contact.twitter || '');
        setLinkedin(config.contact.linkedin || '');
        setFraudAlertText(config.contact.fraudAlertText || '');
      }
      if (config.rates) {
        setMinTermDays(config.rates.minTermDays ?? 62);
        setMaxTermDays(config.rates.maxTermDays ?? 120);
        setMinApr(config.rates.minApr ?? 24.78);
        setMaxApr(config.rates.maxApr ?? 60.0);
        setExampleAmount(config.rates.exampleAmount ?? 2000);
        setExampleTermDays(config.rates.exampleTermDays ?? 91);
        setExampleDailyInterest(config.rates.exampleDailyInterest ?? 0.15);
        setExampleInitiationFee(config.rates.exampleInitiationFee ?? 265);
        setExampleServiceFee(config.rates.exampleServiceFee ?? 69);
      }
      if (config.faqs && config.faqs.length > 0) {
        setFaqs(config.faqs);
      }
    }
  }, [tenant]);

  // Image Upload handler
  const handleImageUpload = async (file: File, type: 'logo' | 'hero') => {
    const isLogo = type === 'logo';
    if (isLogo) setUploadingLogo(true);
    else setUploadingHero(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await axios.post(`${API_URL}/api/tenant-settings/upload`, formData, {
        headers: {
          ...getHeaders(),
          'Content-Type': 'multipart/form-data',
        },
      });

      if (isLogo) {
        setLogoUrl(res.data.url);
        toast.success('Logo uploaded and applied to preview! Click publish to save.');
      } else {
        setHeroImage(res.data.url);
        toast.success('Hero image uploaded and applied to preview! Click publish to save.');
      }
    } catch (err: any) {
      const msg = err.response?.data?.error || 'Failed to upload image file';
      toast.error(msg);
    } finally {
      if (isLogo) setUploadingLogo(false);
      else setUploadingHero(false);
    }
  };

  // Save settings mutation
  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        logoUrl: logoUrl || null,
        primaryColor,
        landingPageConfig: {
          ...(tenant?.landing_page_config || {}),
          hero: {
            title: heroTitle,
            subtitle: heroSubtitle,
            ctaText: heroCta,
            heroImageUrl: heroImage,
          },
          features,
          contact: {
            phone,
            email,
            address,
            whatsapp,
            facebook,
            instagram,
            twitter,
            linkedin,
            fraudAlertText
          },
          rates: {
            minTermDays: Number(minTermDays),
            maxTermDays: Number(maxTermDays),
            minApr: Number(minApr),
            maxApr: Number(maxApr),
            exampleAmount: Number(exampleAmount),
            exampleTermDays: Number(exampleTermDays),
            exampleDailyInterest: Number(exampleDailyInterest),
            exampleInitiationFee: Number(exampleInitiationFee),
            exampleServiceFee: Number(exampleServiceFee)
          },
          faqs
        }
      };
      const res = await axios.put(`${API_URL}/api/tenant-settings`, payload, { headers: getHeaders() });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Website branding and settings updated successfully ✓');
      queryClient.invalidateQueries({ queryKey: ['tenant-settings'] });
    },
    onError: (err: any) => {
      const msg = err.response?.data?.error || 'Failed to save settings';
      toast.error(msg);
    }
  });

  const setFeatureValue = (idx: number, key: 'title' | 'desc', val: string) => {
    setFeatures(prev => {
      const next = [...prev];
      next[idx] = { ...next[idx], [key]: val };
      return next;
    });
  };

  const handleAddFeature = () => {
    if (features.length >= 6) {
      toast.error('Maximum 6 feature highlights allowed');
      return;
    }
    setFeatures(prev => [...prev, { title: 'New Advantage', desc: 'Advantage description text.' }]);
  };

  const handleRemoveFeature = (idx: number) => {
    if (features.length <= 1) {
      toast.error('Must have at least 1 feature highlight');
      return;
    }
    setFeatures(prev => prev.filter((_, i) => i !== idx));
  };

  const handleAddFAQ = () => {
    setFaqs(prev => [...prev, { q: 'New Question?', a: 'Answer description text.' }]);
  };

  const handleRemoveFAQ = (idx: number) => {
    setFaqs(prev => prev.filter((_, i) => i !== idx));
  };

  const setFAQValue = (idx: number, key: 'q' | 'a', val: string) => {
    setFaqs(prev => {
      const next = [...prev];
      next[idx] = { ...next[idx], [key]: val };
      return next;
    });
  };

  // Pre-cleared curated hero banner options
  const curatedBanners = [
    { name: 'Default Gradient', url: null, color: 'linear-gradient(135deg, #0B1628 0%, #111D32 100%)' },
    { name: 'Corporate Building', url: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?q=80&w=600&auto=format&fit=crop', color: '#1E293B' },
    { name: 'African Family / Trust', url: 'https://images.unsplash.com/photo-1509099836639-18ba1795216d?q=80&w=600&auto=format&fit=crop', color: '#334155' },
    { name: 'Micro-Business Growth', url: 'https://images.unsplash.com/photo-1542838132-92c53300491e?q=80&w=600&auto=format&fit=crop', color: '#0F172A' },
  ];

  if (isLoading) {
    return (
      <AppShell title="Website Customizer">
        <div style={{ color: 'var(--text2)', fontSize: 13 }}>Loading website settings panel...</div>
      </AppShell>
    );
  }

  return (
    <AppShell title="Website Landing Customizer">
      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 20, alignItems: 'start' }}>
        
        {/* Editor Form Panel */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          
          {/* Section 1: Core Branding */}
          <Card title="Portal Branding">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12, fontSize: 11, color: 'var(--text3)' }}>
              <Palette size={13} /> Custom branding colors and identity assets.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 12 }}>
              <Field label="Accent Branding Color">
                <input
                  type="color"
                  value={primaryColor}
                  onChange={e => setPrimaryColor(e.target.value)}
                  style={{ ...inputStyle, padding: '3px 6px', height: 38 }}
                />
              </Field>
              <Field label="Upload Corporate Logo">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={e => {
                      const file = e.target.files?.[0];
                      if (file) handleImageUpload(file, 'logo');
                    }}
                    disabled={uploadingLogo}
                    style={{ display: 'none' }}
                    id="logo-upload-input"
                  />
                  <label
                    htmlFor="logo-upload-input"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      padding: '8px 12px',
                      background: 'var(--bg3)',
                      border: '1px dashed var(--border-secondary)',
                      borderRadius: 8,
                      cursor: 'pointer',
                      fontSize: 12,
                      color: 'var(--text2)',
                    }}
                  >
                    <UploadCloud size={14} style={{ color: primaryColor }} />
                    {uploadingLogo ? 'Uploading file...' : 'Choose File'}
                  </label>
                  <input
                    value={logoUrl}
                    onChange={e => setLogoUrl(e.target.value)}
                    style={inputStyle}
                    placeholder="Or paste external URL"
                  />
                </div>
              </Field>
            </div>
          </Card>

          {/* Section 2: Hero Customization */}
          <Card title="Hero Banner Copy & Image">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12, fontSize: 11, color: 'var(--text3)' }}>
              <Sparkles size={13} /> Customize the headline and main descriptions of your borrower site.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Field label="Hero Title / Headline">
                <input
                  value={heroTitle}
                  onChange={e => setHeroTitle(e.target.value)}
                  style={inputStyle}
                  placeholder="Headline copy"
                />
              </Field>
              <Field label="Hero Subtitle / Description">
                <textarea
                  value={heroSubtitle}
                  onChange={e => setHeroSubtitle(e.target.value)}
                  style={{ ...inputStyle, height: 60, resize: 'none' }}
                  placeholder="Detailed description copy"
                />
              </Field>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 12 }}>
                <Field label="Button CTA text">
                  <input
                    value={heroCta}
                    onChange={e => setHeroCta(e.target.value)}
                    style={inputStyle}
                  />
                </Field>
                <Field label="Upload Custom Hero Image">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        if (file) handleImageUpload(file, 'hero');
                      }}
                      disabled={uploadingHero}
                      style={{ display: 'none' }}
                      id="hero-upload-input"
                    />
                    <label
                      htmlFor="hero-upload-input"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        padding: '8px 12px',
                        background: 'var(--bg3)',
                        border: '1px dashed var(--border-secondary)',
                        borderRadius: 8,
                        cursor: 'pointer',
                        fontSize: 12,
                        color: 'var(--text2)',
                      }}
                    >
                      <UploadCloud size={14} style={{ color: primaryColor }} />
                      {uploadingHero ? 'Uploading file...' : 'Choose File'}
                    </label>
                    <input
                      value={heroImage || ''}
                      onChange={e => setHeroImage(e.target.value || null)}
                      style={inputStyle}
                      placeholder="Or paste external URL"
                    />
                  </div>
                </Field>
              </div>
            </div>

            {/* Curated Banners */}
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 10, color: 'var(--text2)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.4px', marginBottom: 8 }}>
                <ImageIcon size={11} style={{ marginRight: 4, verticalAlign: 'middle' }} /> Curated Hero Banners
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                {curatedBanners.map((b) => (
                  <button
                    key={b.name}
                    type="button"
                    onClick={() => setHeroImage(b.url)}
                    style={{
                      height: 56,
                      borderRadius: 8,
                      border: heroImage === b.url ? `2px solid ${primaryColor}` : '1px solid var(--border-secondary)',
                      background: b.url ? `url(${b.url}) center/cover` : b.color,
                      cursor: 'pointer',
                      position: 'relative',
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'end',
                      padding: 4
                    }}
                  >
                    <div style={{ fontSize: 8, color: '#fff', background: 'rgba(0,0,0,.6)', padding: '2px 4px', borderRadius: 4, width: '100%', textAlign: 'center', fontWeight: 600 }}>
                      {b.name}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {/* Section 3: Feature Highlights */}
          <Card title="Feature Highlights & Advantages">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ fontSize: 11, color: 'var(--text3)' }}>
                <Sparkles size={13} style={{ display: 'inline', marginRight: 4 }} /> Advantages displayed on homepage cards (Max 6).
              </div>
              <Btn variant="secondary" onClick={handleAddFeature} style={{ padding: '4px 10px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Plus size={12} /> Add Advantage
              </Btn>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {features.map((feat, idx) => (
                <div key={idx} style={{ padding: 12, background: 'var(--bg3)', borderRadius: 10, border: '1px solid var(--border)', position: 'relative' }}>
                  <button
                    onClick={() => handleRemoveFeature(idx)}
                    style={{ position: 'absolute', top: 12, right: 12, background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer' }}
                    title="Delete Advantage"
                  >
                    <Trash2 size={14} />
                  </button>
                  <div style={{ fontSize: 9.5, fontWeight: 700, color: primaryColor, marginBottom: 8, textTransform: 'uppercase' }}>Advantage Card #{idx + 1}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingRight: 24 }}>
                    <input
                      value={feat.title}
                      onChange={e => setFeatureValue(idx, 'title', e.target.value)}
                      style={{ ...inputStyle, background: 'var(--bg2)' }}
                      placeholder="Feature title"
                    />
                    <textarea
                      value={feat.desc}
                      onChange={e => setFeatureValue(idx, 'desc', e.target.value)}
                      style={{ ...inputStyle, background: 'var(--bg2)', height: 46, resize: 'none' }}
                      placeholder="Feature description text"
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Section 4: Contact Copy & Social Media */}
          <Card title="Portal Contact & Social Media details">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              <Field label="Phone Contact">
                <input value={phone} onChange={e => setPhone(e.target.value)} style={inputStyle} />
              </Field>
              <Field label="Email Address">
                <input value={email} onChange={e => setEmail(e.target.value)} style={inputStyle} />
              </Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              <Field label="WhatsApp Contact Number">
                <input value={whatsapp} onChange={e => setWhatsapp(e.target.value)} style={inputStyle} placeholder="e.g. 068 000 8661" />
              </Field>
              <Field label="Facebook Page URL">
                <input value={facebook} onChange={e => setFacebook(e.target.value)} style={inputStyle} placeholder="e.g. fb.com/Londolani" />
              </Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 12 }}>
              <Field label="Instagram URL">
                <input value={instagram} onChange={e => setInstagram(e.target.value)} style={inputStyle} placeholder="Optional" />
              </Field>
              <Field label="Twitter/X URL">
                <input value={twitter} onChange={e => setTwitter(e.target.value)} style={inputStyle} placeholder="Optional" />
              </Field>
              <Field label="LinkedIn URL">
                <input value={linkedin} onChange={e => setLinkedin(e.target.value)} style={inputStyle} placeholder="Optional" />
              </Field>
            </div>
            <div style={{ marginBottom: 12 }}>
              <Field label="Physical Office Address (Updates Contact Map Embed)">
                <input value={address} onChange={e => setAddress(e.target.value)} style={inputStyle} />
              </Field>
            </div>
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <Field label="Fraud Alert Warning Banner (Displayed below nav header)">
                <textarea
                  value={fraudAlertText}
                  onChange={e => setFraudAlertText(e.target.value)}
                  style={{ ...inputStyle, height: 50, resize: 'none' }}
                  placeholder="Alert message. Leave empty to hide banner."
                />
              </Field>
            </div>
          </Card>

          {/* Section 5: Rates & Worked Example parameters */}
          <Card title="Rates & Worked Example Calculations">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12, fontSize: 11, color: 'var(--text3)' }}>
              <Percent size={13} /> Customize the repayment disclosures and worked example values.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              <Field label="Minimum Term (Days)">
                <input type="number" value={minTermDays} onChange={e => setMinTermDays(Number(e.target.value))} style={inputStyle} />
              </Field>
              <Field label="Maximum Term (Days)">
                <input type="number" value={maxTermDays} onChange={e => setMaxTermDays(Number(e.target.value))} style={inputStyle} />
              </Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              <Field label="Minimum APR (%)">
                <input type="number" step="0.01" value={minApr} onChange={e => setMinApr(Number(e.target.value))} style={inputStyle} />
              </Field>
              <Field label="Maximum APR (%)">
                <input type="number" step="0.01" value={maxApr} onChange={e => setMaxApr(Number(e.target.value))} style={inputStyle} />
              </Field>
            </div>
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              <Field label="Example Loan Amount (R)">
                <input type="number" value={exampleAmount} onChange={e => setExampleAmount(Number(e.target.value))} style={inputStyle} />
              </Field>
              <Field label="Example Loan Term (Days)">
                <input type="number" value={exampleTermDays} onChange={e => setExampleTermDays(Number(e.target.value))} style={inputStyle} />
              </Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
              <Field label="Daily Interest Rate (%)">
                <input type="number" step="0.01" value={exampleDailyInterest} onChange={e => setExampleDailyInterest(Number(e.target.value))} style={inputStyle} />
              </Field>
              <Field label="Initiation Fee (R)">
                <input type="number" value={exampleInitiationFee} onChange={e => setExampleInitiationFee(Number(e.target.value))} style={inputStyle} />
              </Field>
              <Field label="Monthly Service Fee (R)">
                <input type="number" value={exampleServiceFee} onChange={e => setExampleServiceFee(Number(e.target.value))} style={inputStyle} />
              </Field>
            </div>
          </Card>

          {/* Section 6: FAQ Customizer */}
          <Card title="Accordion FAQ Manager">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ fontSize: 11, color: 'var(--text3)' }}>
                <HelpCircle size={13} style={{ display: 'inline', marginRight: 4 }} /> Manage the collapsible Q&A accordion list.
              </div>
              <Btn variant="secondary" onClick={handleAddFAQ} style={{ padding: '4px 10px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Plus size={12} /> Add FAQ
              </Btn>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {faqs.map((faq, idx) => (
                <div key={idx} style={{ padding: 12, background: 'var(--bg3)', borderRadius: 10, border: '1px solid var(--border)', position: 'relative' }}>
                  <button
                    onClick={() => handleRemoveFAQ(idx)}
                    style={{ position: 'absolute', top: 12, right: 12, background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer' }}
                    title="Delete FAQ"
                  >
                    <Trash2 size={14} />
                  </button>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingRight: 24 }}>
                    <input
                      value={faq.q}
                      onChange={e => setFAQValue(idx, 'q', e.target.value)}
                      style={{ ...inputStyle, background: 'var(--bg2)', fontWeight: 600 }}
                      placeholder="Question string"
                    />
                    <textarea
                      value={faq.a}
                      onChange={e => setFAQValue(idx, 'a', e.target.value)}
                      style={{ ...inputStyle, background: 'var(--bg2)', height: 46, resize: 'none' }}
                      placeholder="Answer string"
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Save Button */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
            <Btn
              variant="primary"
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 24px' }}
            >
              <Save size={14} /> {saveMutation.isPending ? 'Saving Customizations...' : 'Publish Branding Setup'}
            </Btn>
          </div>
        </div>

        {/* Live Device Preview Viewport */}
        <div>
          <div style={{ position: 'sticky', top: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, fontWeight: 700, color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: '.8px', marginBottom: 10 }}>
              <Eye size={12} /> Dynamic Borrower Site Preview
            </div>

            {/* Mobile frame */}
            <div style={{
              width: '100%',
              maxWidth: 340,
              height: 620,
              margin: '0 auto',
              background: '#0B1628',
              borderRadius: 36,
              border: '12px solid #1e293b',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)',
              position: 'relative',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column'
            }}>
              {/* Speaker notch */}
              <div style={{ position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)', width: 110, height: 16, background: '#1e293b', borderRadius: '0 0 12px 12px', zIndex: 100 }} />

              {/* Viewport Content */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '24px 14px 14px', fontFamily: 'sans-serif' }} className="scrollbar-none">
                
                {/* Header */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 10, borderBottom: '1px solid rgba(255,255,255,.05)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <div style={{ width: 18, height: 18, borderRadius: 4, background: primaryColor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 7, fontWeight: 800, color: '#fff' }}>
                      {tenant?.name?.substring(0, 2).toUpperCase() || 'LM'}
                    </div>
                    <span style={{ fontSize: 10, fontWeight: 700, color: '#fff' }}>{tenant?.name || 'LendGo'}</span>
                  </div>
                  <div style={{ fontSize: 7, background: primaryColor, color: '#fff', padding: '2px 6px', borderRadius: 10, fontWeight: 700, textTransform: 'uppercase' }}>APPLY</div>
                </div>

                {/* Fraud Alert mock banner */}
                {fraudAlertText && (
                  <div style={{ background: '#FEF3C7', padding: 6, fontSize: 6, color: '#92400E', borderBottom: '1px solid #FDE68A', marginTop: 4, borderRadius: 4, fontWeight: 600 }}>
                     Fraud Alert: {fraudAlertText.substring(0, 48)}...
                  </div>
                )}

                {/* Hero */}
                <div style={{
                  padding: '24px 10px',
                  borderRadius: 14,
                  marginTop: 10,
                  position: 'relative',
                  overflow: 'hidden',
                  background: heroImage ? `linear-gradient(rgba(11,22,40,.85), rgba(11,22,40,.95)), url(${heroImage}) center/cover` : 'linear-gradient(135deg, #0B1628 0%, #111D32 100%)'
                }}>
                  <div style={{ fontSize: 6, fontWeight: 700, color: primaryColor, background: 'var(--border)', padding: '2px 6px', borderRadius: 10, display: 'inline-block', marginBottom: 6 }}>
                    NCR REGISTERED
                  </div>
                  <h3 style={{ fontSize: 15, fontWeight: 800, color: '#fff', lineHeight: 1.25, marginBottom: 6 }}>{heroTitle}</h3>
                  <p style={{ fontSize: 9, color: '#94a3b8', lineHeight: 1.4, marginBottom: 12 }}>{heroSubtitle}</p>
                  
                  {/* Slider widget mock */}
                  <div style={{ background: '#fff', borderRadius: 12, padding: 10, boxShadow: '0 4px 12px rgba(0,0,0,.15)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <span style={{ fontSize: 7, color: '#64748b', fontWeight: 600 }}>Amount</span>
                      <span style={{ fontSize: 9, fontWeight: 800, color: '#0f172a' }}>R {exampleAmount}</span>
                    </div>
                    <div style={{ height: 4, background: '#f1f5f9', borderRadius: 2, position: 'relative', marginBottom: 10 }}>
                      <div style={{ width: '40%', height: '100%', background: primaryColor, borderRadius: 2 }} />
                    </div>
                    <div style={{ height: 20, borderRadius: 6, background: primaryColor, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 8, fontWeight: 700, cursor: 'default' }}>
                      {heroCta}
                    </div>
                  </div>
                </div>

                {/* Features */}
                <div style={{ marginTop: 16 }}>
                  <h4 style={{ fontSize: 10, fontWeight: 800, color: '#fff', textAlign: 'center', marginBottom: 10 }}>Why South Africans Choose Us</h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {features.map((feat, i) => (
                      <div key={i} style={{ background: '#111D32', borderRadius: 8, padding: 8, border: '1px solid rgba(255,255,255,.03)' }}>
                        <h5 style={{ fontSize: 9, fontWeight: 700, color: '#fff', marginBottom: 2 }}>{feat.title || 'Feature Title'}</h5>
                        <p style={{ fontSize: 8, color: '#94a3b8', lineHeight: 1.3 }}>{feat.desc || 'Feature description copy'}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Footer */}
                <div style={{ marginTop: 20, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,.05)', display: 'flex', flexDirection: 'column', gap: 6, color: '#64748b', fontSize: 7 }}>
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                    <Phone size={8} style={{ color: primaryColor }} /> <span>{phone}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                    <Mail size={8} style={{ color: primaryColor }} /> <span>{email}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                    <MapPin size={8} style={{ color: primaryColor }} /> <span>{address}</span>
                  </div>
                  {whatsapp && (
                    <div style={{ display: 'flex', gap: 4, alignItems: 'center', color: '#10b981' }}>
                      <MessageCircle size={8} /> <span>WhatsApp: {whatsapp}</span>
                    </div>
                  )}
                  <div style={{ borderTop: '1px solid rgba(255,255,255,.03)', paddingTop: 6, fontSize: 6, textAlign: 'center' }}>
                    NCR Registration: {tenant?.ncr_number || 'Pending'}
                  </div>
                </div>

              </div>
            </div>

          </div>
        </div>

      </div>
    </AppShell>
  );
}
