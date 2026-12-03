/**
 * Admin › Pilotage › Social Media Studio (V3.18).
 *
 * Two studios that produce ready-to-post visuals from the site's real data:
 *   - Statistics: Top 10 of the most consulted brands / models;
 *   - Versus: two vehicles compared spec by spec.
 * Settings on the left, live Canvas preview on the right (above on phones),
 * PNG / JSON export. Nothing is published to social networks and nothing is
 * written to the site: catalogue and analytics are read-only.
 */
import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileJson, Loader2, RotateCcw, Undo2 } from 'lucide-react';
import {
  BANNER_CONTROLS, FORMAT_ORDER, FORMATS, MARGIN_CONTROLS, NON_VALIDATED_STATS_FORMATS, SPEC_KEYS,
  type Banner, type FormatKey, type SpecKey,
} from './studioConfig';
import { createInitialState, studioReducer, type StudioAction, type StudioState, type VehicleSide } from './studioState';
import { drawStats, drawVersus, type Ctx, type Img, type RenderReport, type VersusSideInput } from './canvasEngine';
import { winner, type CatalogModel } from './specValues';
import { motoScootStudioData, type StudioDataAdapter } from './studioData';
import { buildExportJson, canvasToPng, downloadBlob, exportBaseName } from './studioExport';
import { StatsPanel, type RankingStatus } from './StatsPanel';
import { VersusPanel, type CatalogStatus } from './VersusPanel';
import { Field, Section, Slider, SmallButton, Toggle, inputCls } from './StudioControls';
import { useConfirm } from '../ConfirmDialog';

const LOGO_SRC = '/social-studio/logo-m.png';

/* ---------------- images: load + decode once, keyed by src ---------------- */

type ImgEntry = { status: 'loading' | 'ok' | 'error'; img: HTMLImageElement | null };

function useImageCache() {
  const cache = useRef(new Map<string, ImgEntry>());
  const [version, bump] = useState(0);
  const get = useCallback((src: string | null | undefined): ImgEntry | null => {
    if (!src) return null;
    const hit = cache.current.get(src);
    if (hit) return hit;
    const entry: ImgEntry = { status: 'loading', img: null };
    cache.current.set(src, entry);
    const im = new Image();
    // Same-origin uploads or servers that allow CORS: the canvas stays
    // exportable. Anything else fails here, visibly, instead of tainting it.
    if (/^https?:/i.test(src)) im.crossOrigin = 'anonymous';
    im.decoding = 'async';
    im.onload = () => {
      (im.decode ? im.decode() : Promise.resolve()).catch(() => undefined).then(() => {
        cache.current.set(src, { status: 'ok', img: im });
        bump((n) => n + 1);
      });
    };
    im.onerror = () => { cache.current.set(src, { status: 'error', img: null }); bump((n) => n + 1); };
    im.src = src;
    return entry;
  }, []);
  return { get, version };
}

/* ---------------- fonts used by the reference (Inter is the site font) ---------------- */

function useFontsReady() {
  const [ready, setReady] = useState(typeof document === 'undefined' || !('fonts' in document));
  useEffect(() => {
    if (!('fonts' in document)) return;
    let alive = true;
    Promise.all(['400', '700', '800', '900'].map((w) => document.fonts.load(`${w} 40px Inter`)))
      .catch(() => undefined)
      .then(() => document.fonts.ready)
      .then(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, []);
  return ready;
}

/* ---------------- banner + safe zones (common to both studios) ---------------- */

const CommonSections: React.FC<{
  state: StudioState;
  dispatch: React.Dispatch<Parameters<typeof studioReducer>[1]>;
}> = ({ state, dispatch }) => {
  const draft = state.drafts[state.module][state.format];
  const b = draft.banner;
  const m = state.margins[state.format];
  const fmt = FORMATS[state.format];
  const setBanner = (patch: Partial<Banner>) => dispatch({ type: 'setBanner', patch });
  const inline = b.footerLayout === 'inline';
  return (
    <>
      <Section title="04 · Bandeau publicitaire commun">
        <Toggle label="Afficher le bandeau" checked={b.footer} onChange={(v) => setBanner({ footer: v })} />
        <Field label="Disposition">
          {(id) => (
            <select id={id} className={inputCls} value={b.footerLayout} onChange={(e) => setBanner({ footerLayout: e.target.value as Banner['footerLayout'] })}>
              <option value="inline">Une ligne · Regular + Bold</option>
              <option value="stacked">Deux lignes</option>
            </select>
          )}
        </Field>
        <Field label={inline ? 'Texte Regular (400)' : 'Première ligne'}>{(id) => <input id={id} className={inputCls} value={b.line1} onChange={(e) => setBanner({ line1: e.target.value })} />}</Field>
        <Field label={inline ? 'Texte Bold (700)' : 'Deuxième ligne'}>{(id) => <input id={id} className={inputCls} value={b.line2} onChange={(e) => setBanner({ line2: e.target.value })} />}</Field>
        {BANNER_CONTROLS.map((d) => (
          <Slider key={d.key} def={d} value={b[d.key]} disabled={d.key === 'inter' && inline} hint={d.key === 'inter' && inline ? 'Disponible en disposition deux lignes' : undefined} onChange={(v) => setBanner({ [d.key]: v } as Partial<Banner>)} />
        ))}
        <p className="text-[11px] text-slate-500">Réglages propres à ce studio et à ce format.</p>
      </Section>

      <Section title="05 · Zones de sécurité">
        <Toggle label="Respecter les marges de sécurité (Safe Zones)" checked={draft.safe} onChange={(v) => dispatch({ type: 'setSafe', safe: v })} />
        <p className="text-[11px] text-slate-500">
          Safe Zones {fmt.label} : haut {fmt.safe.top} · bas {fmt.safe.bottom} · gauche {fmt.safe.left} · droite {fmt.safe.right} px + 12 px. Presets prudents, pas une garantie officielle des plateformes.
        </p>
        {!draft.safe && (
          <div className="rounded-xl border border-slate-200 p-3 space-y-2">
            <h4 className="text-xs font-black text-slate-900">Marges manuelles · communes aux deux studios pour ce format</h4>
            {MARGIN_CONTROLS.map((d) => (
              <Slider key={d.key} def={d} value={m[d.margin]} onChange={(v) => dispatch({ type: 'setMargin', key: d.margin, value: v })} />
            ))}
            <p className="text-[11px] text-slate-500" aria-live="polite">Zone de contenu : {1080 - m.left - m.right} × {fmt.height - m.top - m.bottom} px</p>
            <SmallButton onClick={() => dispatch({ type: 'resetMargins' })}><RotateCcw size={13} /> Réinitialiser les marges du format</SmallButton>
          </div>
        )}
        {state.format.startsWith('t') && <Toggle label="Simuler TikTok RTL (inverse les marges latérales)" checked={state.rtl} onChange={(v) => dispatch({ type: 'setRtl', rtl: v })} />}
        <Toggle label="Afficher les zones à risque (jamais exportées)" checked={state.guides} onChange={(v) => dispatch({ type: 'setGuides', guides: v })} />
      </Section>
    </>
  );
};

/* ---------------- main ---------------- */

const SocialMediaStudioTab: React.FC<{ data?: StudioDataAdapter }> = ({ data = motoScootStudioData }) => {
  const [state, applyAction] = useReducer(studioReducer, undefined, () => createInitialState());
  /* Resets can be undone. Nothing is saved, so a slip would otherwise lose all the tuning.
     The offer stays until the next change (no timer: everyone gets the time they need). */
  const [undo, setUndo] = useState<{ message: string; before: StudioState } | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const dispatch = useCallback((a: StudioAction) => {
    const s = stateRef.current;
    if (a.type === 'resetPreset') setUndo({ message: `Preset ${s.module === 'stats' ? 'Statistics' : 'Versus'} · ${FORMATS[s.format].label} réinitialisé.`, before: s });
    else if (a.type === 'resetAll') setUndo({ message: 'Presets, marges et options réinitialisés.', before: s });
    else if (a.type !== 'catalogLoaded') setUndo(null); // data arriving is not a change by the admin
    applyAction(a);
  }, []);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { get: getImage, version: imagesVersion } = useImageCache();
  const fontsReady = useFontsReady();
  const [report, setReport] = useState<RenderReport | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm(); // same dialog as the other admin tabs

  /* Rankings — the latest filter wins; older answers are aborted/ignored. */
  const [ranking, setRanking] = useState<RankingStatus>({ status: 'loading' });
  const [rankingTick, setRankingTick] = useState(0);
  const f = state.statsFilter;
  const shownKind = useRef(f.kind); // brands or models: what the ranking on screen lists
  useEffect(() => {
    if (f.period === 'custom' && (!f.from || !f.to || f.from > f.to)) { setRanking({ status: 'invalid', message: 'Dates invalides : la date de début doit précéder la date de fin.' }); return; }
    if (f.period === 'specific' && !/^\d{4}-\d{2}$/.test(f.month)) { setRanking({ status: 'invalid', message: 'Choisissez un mois.' }); return; }
    const ctl = new AbortController();
    // Keep what is on screen until the new answer arrives (export stays blocked meanwhile),
    // unless it lists the other kind: brands under a "models" title would be wrong.
    const keep = shownKind.current === f.kind;
    setRanking((prev) => ({ status: 'loading', previous: !keep ? undefined : prev.status === 'ok' ? prev.data : prev.status === 'loading' ? prev.previous : undefined }));
    data.rankings({ ...f, timezone: 'Africa/Tunis', limit: 10 }, ctl.signal)
      .then((res) => { if (!ctl.signal.aborted) { shownKind.current = f.kind; setRanking({ status: 'ok', data: res }); } })
      .catch((e) => { if (!ctl.signal.aborted) setRanking({ status: 'error', message: e?.message || 'requête impossible' }); });
    return () => ctl.abort();
  }, [data, f.kind, f.period, f.month, f.from, f.to, f.category, rankingTick]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Catalogue — loaded when Versus is opened, per category, latest wins. */
  const [catalog, setCatalog] = useState<CatalogStatus>({ status: 'loading' });
  const [catalogTick, setCatalogTick] = useState(0);
  const category = state.versus.category;
  const versusOpened = useRef(false);
  if (state.module === 'versus') versusOpened.current = true;
  useEffect(() => {
    if (!versusOpened.current) return;
    const ctl = new AbortController();
    setCatalog({ status: 'loading' });
    data.catalog({ category }, ctl.signal)
      .then((models: CatalogModel[]) => {
        if (ctl.signal.aborted) return;
        setCatalog({ status: 'ok', models });
        dispatch({ type: 'catalogLoaded', category, models });
      })
      .catch((e) => { if (!ctl.signal.aborted) setCatalog({ status: 'error', message: e?.message || 'requête impossible' }); });
    return () => ctl.abort();
  }, [data, category, catalogTick, state.module === 'versus']); // eslint-disable-line react-hooks/exhaustive-deps

  const logo = getImage(LOGO_SRC);
  const format: FormatKey = state.format;
  const fmt = FORMATS[format];

  /* Everything the engine needs, derived from the state. */
  const versusSides = useMemo(() => state.versus.sides.map((side: VehicleSide, i): VersusSideInput & { state: string; errors: string[] } => {
    const tag = i ? 'B' : 'A';
    const entry = getImage(side.fields.photo?.src);
    let imageError: string | null = null;
    let label = '';
    if (side.mode === 'catalog' && !side.catalogId) imageError = `Choisir un modèle ${tag} du catalogue`;
    else if (!side.fields.photo) imageError = side.mode === 'catalog' ? `Photo manquante pour la fiche ${tag} : ajoutez-la dans Fiches techniques ou passez en fiche manuelle.` : `Ajouter une photo du véhicule ${tag}`;
    else if (entry?.status === 'loading') { imageError = `Photo du véhicule ${tag} en cours de chargement`; label = 'Chargement de la photo…'; }
    else if (entry?.status === 'error') { imageError = `Photo du véhicule ${tag} indisponible (refusée par son serveur ou sans autorisation CORS) : importez-la en fiche manuelle.`; label = 'Photo indisponible.'; }
    else if (entry?.img) label = `Photo ${side.fields.photo.origin === 'upload' ? 'importée' : 'du catalogue'} · ${entry.img.naturalWidth} × ${entry.img.naturalHeight} px (proportions conservées)`;
    const unselected = side.mode === 'catalog' && !side.catalogId;
    // Shown inside the vehicle's own block (the summary under the preview keeps them all).
    const errors = [
      ...(!side.fields.name.trim() && !unselected ? [`Nom du véhicule ${tag} requis`] : []),
      ...(imageError && entry?.status !== 'loading' ? [imageError] : []),
    ];
    return { name: side.fields.name, year: side.fields.year, image: entry?.status === 'ok' ? entry.img : null, imageError, unselected, specs: side.fields.specs, state: label, errors };
  }), [state.versus.sides, getImage, imagesVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const winners = useMemo(() => {
    const [a, b] = state.versus.sides;
    return Object.fromEntries(SPEC_KEYS.map((k) => [k, winner(k, a.fields.specs[k], b.fields.specs[k], a, b)])) as Record<SpecKey, number>;
  }, [state.versus.sides]);

  const render = useCallback((ctx: Ctx, guides: boolean): RenderReport => {
    const draft = state.drafts[state.module][format];
    const base = { format, safe: draft.safe, margins: state.margins[format], rtl: state.rtl, guides, banner: draft.banner };
    if (state.module === 'stats') {
      const shown = ranking.status === 'ok' ? ranking.data : ranking.status === 'loading' ? ranking.previous : undefined;
      return drawStats(ctx, {
        ...base,
        comp: state.drafts.stats[format].composition,
        kind: state.statsFilter.kind,
        rows: shown ? shown.items.map((r) => ({ label: r.label, percentage: r.percentage })) : [],
        periodLabel: shown ? shown.periodLabel : '',
        available: !!shown && shown.items.length > 0,
        logo: logo?.status === 'ok' ? (logo.img as Img) : null,
      });
    }
    const [a, b] = state.versus.sides;
    const dataErrors: string[] = [];
    if (a.mode === 'catalog' && b.mode === 'catalog' && a.catalogId && a.catalogId === b.catalogId) dataErrors.push('Choisir deux modèles différents');
    return drawVersus(ctx, {
      ...base,
      comp: state.drafts.versus[format].composition,
      category: state.versus.category,
      sides: [versusSides[0], versusSides[1]],
      winners,
      dataErrors,
    });
  }, [state, format, ranking, logo, versusSides, winners, imagesVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Phones: the preview scrolls away while the settings below are adjusted.
     A bottom bar then keeps a small copy of it and the export at hand. */
  const thumbRef = useRef<HTMLCanvasElement>(null);
  const [previewInView, setPreviewInView] = useState(true);
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setPreviewInView(e.isIntersecting && e.intersectionRatio >= 0.25), { threshold: [0, 0.25] });
    io.observe(cv);
    return () => io.disconnect();
  }, []);
  const showPreview = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    cv.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    cv.focus({ preventScroll: true }); // the bar hides itself: keep keyboard focus on the preview
  };

  /* One draw per state change (after fonts/images are decoded). */
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    cv.width = fmt.width;
    cv.height = fmt.height;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const r = render(ctx, state.guides);
    // Same picture, small, for the phone bar (48 px high, drawn at 2x for sharp screens).
    const thumb = thumbRef.current;
    const tctx = thumb?.getContext('2d');
    if (thumb && tctx) {
      thumb.height = 96;
      thumb.width = Math.round((96 * fmt.width) / fmt.height);
      tctx.imageSmoothingQuality = 'high';
      tctx.drawImage(cv, 0, 0, thumb.width, thumb.height);
    }
    setReport((prev) => (prev && JSON.stringify(prev) === JSON.stringify(r) ? prev : r));
  }, [render, fmt.width, fmt.height, state.guides, fontsReady]);

  const busy = !fontsReady || (state.module === 'stats' && ranking.status === 'loading');
  const blocking = [
    ...(report?.errors || []),
    ...(!fontsReady ? ['Polices en cours de chargement'] : []),
    ...(state.module === 'stats' && ranking.status === 'error' ? ['Classement indisponible (erreur analytics)'] : []),
    ...(state.module === 'stats' && ranking.status === 'invalid' ? [ranking.message] : []),
  ];
  const canExport = !busy && !exporting && blocking.length === 0;
  const rankingData = ranking.status === 'ok' ? ranking.data : null;

  /* Last successful export, cleared as soon as a setting changes. */
  const [exported, setExported] = useState<{ kind: 'PNG' | 'JSON'; name: string } | null>(null);
  useEffect(() => setExported(null), [state]);

  const exportPng = async () => {
    setExportError(null);
    setExported(null);
    setExporting(true);
    try {
      const cv = document.createElement('canvas');
      cv.width = fmt.width;
      cv.height = fmt.height;
      const ctx = cv.getContext('2d');
      if (!ctx) throw new Error('Canvas indisponible.');
      const r = render(ctx, false); // never the guides
      if (r.errors.length) throw new Error(`À corriger : ${r.errors.join(' · ')}`);
      if (cv.width !== fmt.width || cv.height !== fmt.height) throw new Error('Dimensions d’export inattendues.');
      const name = `${exportBaseName(state, rankingData)}.png`;
      downloadBlob(await canvasToPng(cv), name);
      setExported({ kind: 'PNG', name });
    } catch (e: any) {
      setExportError(e?.message || 'Export impossible.');
    } finally {
      setExporting(false);
    }
  };

  const exportJson = () => {
    const json = buildExportJson(state, rankingData, { errors: blocking, warnings: report?.warnings || [] });
    const name = `${exportBaseName(state, rankingData)}.json`;
    downloadBlob(new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' }), name);
    setExportError(null);
    setExported({ kind: 'JSON', name });
  };

  /* One short export status, shown next to the export button and in the phone bar. */
  const exportStatus = exporting ? { text: 'Export en cours…', cls: 'text-slate-600' }
    : exportError ? { text: 'Export impossible', cls: 'text-red-700' }
    : busy ? { text: 'Préparation…', cls: 'text-slate-600' }
    : blocking.length > 0 ? { text: `${blocking.length} point${blocking.length > 1 ? 's' : ''} à corriger`, cls: 'text-red-700' }
    : exported ? { text: `${exported.kind} exporté`, cls: 'text-emerald-700' }
    : { text: 'Prêt à exporter', cls: 'text-emerald-700' };

  const isStats = state.module === 'stats';
  const draft = state.drafts[state.module][format];
  const unvalidated = isStats && NON_VALIDATED_STATS_FORMATS.includes(format);

  return (
    <div className="space-y-4">
      {confirmDialog}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-900">Social Media Studio <span className="text-primary-600">V3.18</span></h2>
          <p className="text-sm text-slate-600">Visuels prêts à publier à partir des données réelles du site. Export PNG / JSON, aucune publication automatique.</p>
        </div>
        <div role="tablist" aria-label="Modules" className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
          {([['stats', 'Statistiques'], ['versus', 'Comparatif']] as const).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              type="button"
              aria-selected={state.module === key}
              onClick={() => dispatch({ type: 'setModule', module: key })}
              className={`px-3 py-1.5 rounded-lg text-left transition duration-100 ease-out active:scale-[0.98] motion-reduce:active:scale-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${state.module === key ? 'bg-primary-600 text-white active:bg-primary-700' : 'text-slate-700 hover:bg-slate-50 active:bg-slate-100'}`}
            >
              <span className="block text-sm font-bold">{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(320px,400px)_minmax(0,1fr)] items-start">
        {/* Preview first on phones, right column on desktop. Capped to the screen height so every button stays reachable while it sticks. */}
        <div className="order-1 lg:order-2 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto space-y-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-slate-900">Aperçu en direct</h3>
                <p className="text-xs text-slate-500 tabular-nums">{fmt.width} × {fmt.height} px · {fmt.ratio}</p>
              </div>
              {/* The main action sits next to the format, visible without scrolling. */}
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Format">
                  {(id) => (
                    <select id={id} className={`${inputCls} w-auto`} value={format} onChange={(e) => dispatch({ type: 'setFormat', format: e.target.value as FormatKey })}>
                      {FORMAT_ORDER.map((k) => <option key={k} value={k}>{FORMATS[k].label}</option>)}
                    </select>
                  )}
                </Field>
                <SmallButton tone="primary" disabled={!canExport} onClick={exportPng} aria-describedby="studio-export-status">
                  {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Exporter PNG
                </SmallButton>
              </div>
            </div>
            {/* Why the button is greyed out, or that the file is ready: right under it, not below the preview. */}
            <p id="studio-export-status" className={`-mt-1.5 flex text-xs font-semibold xl:justify-end ${exportStatus.cls}`}>
              {exportStatus.text}
              <span className="sr-only" aria-live="polite">{exported ? `Fichier exporté : ${exported.name}` : ''}</span>
            </p>
            <div className="rounded-xl bg-slate-100 p-2 flex justify-center">
              <canvas
                ref={canvasRef}
                tabIndex={-1}
                width={fmt.width}
                height={fmt.height}
                role="img"
                aria-label={`Aperçu ${isStats ? 'Statistics' : 'Versus'} · ${fmt.label}`}
                className={`block h-auto max-w-full shadow-sm bg-white transition-opacity duration-150 ${isStats && ranking.status === 'loading' && ranking.previous ? 'opacity-60' : ''}`}
                style={{ width: 'auto', maxHeight: '72vh', aspectRatio: `${fmt.width} / ${fmt.height}` }}
              />
            </div>
            <div aria-live="polite" className="space-y-1.5 text-xs">
              {busy && <p className="flex items-center gap-1.5 text-slate-600"><Loader2 size={13} className="animate-spin" /> Préparation des données et des polices…</p>}
              {!busy && blocking.length > 0 && (
                <p className="flex items-start gap-1.5 text-red-700"><AlertTriangle size={14} className="shrink-0 mt-px" /> À corriger : {blocking.join(' · ')}</p>
              )}
              {!busy && blocking.length === 0 && (
                <p className="flex items-start gap-1.5 text-emerald-700"><CheckCircle2 size={14} className="shrink-0 mt-px" /> Composition dans les limites calculées · données du site, à vérifier avant publication.</p>
              )}
              {(report?.warnings || []).map((w) => <p key={w} className="flex items-start gap-1.5 text-amber-700"><AlertTriangle size={14} className="shrink-0 mt-px" /> Attention : {w}</p>)}
              {unvalidated && <p className="text-amber-700">Preset Statistics {fmt.label} non encore validé graphiquement : réglages généraux et Safe Zones par défaut, ajustez si besoin.</p>}
              {exportError && <p className="text-red-700" role="alert">{exportError}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <SmallButton onClick={exportJson} disabled={busy}><FileJson size={14} /> Exporter JSON</SmallButton>
              <SmallButton onClick={() => dispatch({ type: 'resetPreset' })} title="Remet les réglages de ce studio et de ce format aux valeurs V3.18"><RotateCcw size={13} /> Réinitialiser ce preset</SmallButton>
              <SmallButton tone="danger" onClick={async () => { if (await confirm({ title: 'Tout réinitialiser ?', message: 'Les presets, marges et options des deux studios reviennent aux valeurs V3.18. Les filtres et les véhicules choisis sont conservés.', confirmLabel: 'Tout réinitialiser', variant: 'warning' })) dispatch({ type: 'resetAll' }); }}>Tout réinitialiser</SmallButton>
            </div>
            {undo && (
              <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <span>{undo.message}</span>
                <SmallButton onClick={() => { applyAction({ type: 'restoreState', state: undo.before }); setUndo(null); }}><Undo2 size={13} /> Annuler</SmallButton>
              </div>
            )}
            <p className="text-[11px] text-slate-500">Safe Zones {draft.safe ? 'activées' : 'désactivées (marges manuelles)'} pour {isStats ? 'Statistics' : 'Versus'} · {fmt.label}.</p>
          </div>
        </div>

        <div className="order-2 lg:order-1 space-y-3">
          {isStats ? (
            <StatsPanel
              draft={state.drafts.stats[format]}
              filter={state.statsFilter}
              ranking={ranking}
              info={report?.info || {}}
              dispatch={dispatch}
              onRetry={() => setRankingTick((n) => n + 1)}
            />
          ) : (
            <VersusPanel
              draft={state.drafts.versus[format]}
              data={state.versus}
              catalog={catalog}
              photoStates={[versusSides[0].state, versusSides[1].state]}
              sideErrors={[versusSides[0].errors, versusSides[1].errors]}
              dispatch={dispatch}
              onRetryCatalog={() => setCatalogTick((n) => n + 1)}
            />
          )}
          <CommonSections state={state} dispatch={dispatch} />
        </div>
      </div>

      {/* Phones and tablets: room for the bar below, so the last settings stay reachable. */}
      <div className="h-20 lg:hidden" aria-hidden="true" />
      <div
        inert={previewInView}
        className={`lg:hidden fixed bottom-0 left-0 right-0 md:left-64 z-30 border-t border-slate-200 bg-white/95 backdrop-blur px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(15,23,42,0.08)] transition-[transform,opacity] duration-200 ease-out motion-reduce:translate-y-0 motion-reduce:transition-opacity motion-reduce:duration-150 ${previewInView ? 'pointer-events-none translate-y-[calc(100%+1.5rem)] motion-reduce:opacity-0' : 'translate-y-0 opacity-100'}`}
      >
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={showPreview}
            className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-lg pr-2 text-left transition-colors duration-100 active:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            <canvas
              ref={thumbRef}
              aria-hidden="true"
              className="block shrink-0 rounded border border-slate-200 bg-white"
              style={{ height: 48, width: (48 * fmt.width) / fmt.height }}
            />
            <span className="min-w-0">
              <span className="block text-sm font-bold text-slate-900">Voir l’aperçu</span>
              <span className={`block truncate text-xs ${exportStatus.cls}`}>{exportStatus.text}</span>
            </span>
          </button>
          <SmallButton tone="primary" className="min-h-11 shrink-0" disabled={!canExport} onClick={exportPng} aria-describedby="studio-export-status">
            {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Exporter PNG
          </SmallButton>
        </div>
      </div>
    </div>
  );
};

export default SocialMediaStudioTab;
