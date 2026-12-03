/** Versus Studio — sections 01 Véhicules, 02 Caractéristiques, 03 Composition. */
import React, { useId, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, Loader2, RefreshCw } from 'lucide-react';
import { PHOTO_TYPES, SPEC_DEFS, VERSUS_CONTROLS, type VersusDraft } from './studioConfig';
import type { CatalogModel } from './specValues';
import type { StudioAction, VehicleSide, VersusData } from './studioState';
import { ColorField, Field, Section, Slider, SmallButton, Toggle, inputCls } from './StudioControls';

export type CatalogStatus =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; models: CatalogModel[] };

/** Same raw input limit as the site's upload pipeline (Multer, 25 MB). */
export const MAX_PHOTO_BYTES = 25 * 1024 * 1024;

const modelLabel = (m: CatalogModel) => [m.brand, m.model, m.year].filter(Boolean).join(' · ');

const SideSource: React.FC<{
  i: 0 | 1;
  side: VehicleSide;
  other: VehicleSide;
  hasDraft: boolean;
  catalog: CatalogStatus;
  photoState: string;
  errors: string[];
  dispatch: React.Dispatch<StudioAction>;
}> = ({ i, side, other, hasDraft, catalog, photoState, errors, dispatch }) => {
  const tag = i ? 'B' : 'A';
  const errorsId = useId();
  const describedBy = errors.length ? errorsId : undefined;
  const [search, setSearch] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const models = catalog.status === 'ok' ? catalog.models : [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return models.filter((m) => !q || m.id === side.catalogId || modelLabel(m).toLowerCase().replace(/ · /g, ' ').includes(q));
  }, [models, search, side.catalogId]);
  const readOnly = side.mode === 'catalog';

  const onFile = (file: File | undefined) => {
    setUploadError(null);
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) { setUploadError('Format accepté : PNG, JPEG ou WebP.'); return; }
    if (file.size > MAX_PHOTO_BYTES) { setUploadError('Photo trop lourde (25 Mo maximum).'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      // Kept in memory for this session only: nothing is uploaded to the site.
      dispatch({ type: 'setSideField', side: i, patch: { photo: { src: String(reader.result), origin: 'upload', name: file.name, type: file.type } } });
    };
    reader.onerror = () => setUploadError('Lecture du fichier impossible.');
    reader.readAsDataURL(file);
  };

  const provenance = side.mode === 'manual'
    ? side.record ? `Saisie libre · copie locale de la fiche ${side.record.brand} ${side.record.model} · ne modifie pas le site` : 'Saisie libre · ne modifie pas le site'
    : side.record ? `Fiche catalogue${side.record.updated_at ? ` · mise à jour le ${new Date(side.record.updated_at).toLocaleDateString('fr-FR')}` : ''}` : '';

  return (
    // A thin rule above each vehicle instead of a box inside the section's card (no card in a card).
    <div className="border-t border-slate-200 pt-3">
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-xs font-black text-slate-900">Véhicule {tag}</legend>
      <Field label={`Source du véhicule ${tag}`}>
        {(id) => (
          <select id={id} className={inputCls} value={side.mode} onChange={(e) => dispatch({ type: 'setSideMode', side: i, mode: e.target.value as VehicleSide['mode'] })}>
            <option value="catalog">Modèle du catalogue</option>
            <option value="manual">Fiche manuelle</option>
          </select>
        )}
      </Field>
      {side.mode === 'catalog' && (
        <>
          <Field label="Rechercher par marque, modèle, année">
            {(id) => <input id={id} type="search" className={inputCls} value={search} placeholder="Rechercher…" onChange={(e) => setSearch(e.target.value)} />}
          </Field>
          <Field label="Modèle disponible">
            {(id) => (
              <select
                id={id}
                className={inputCls}
                value={side.catalogId || ''}
                disabled={catalog.status !== 'ok'}
                aria-invalid={side.mode === 'catalog' && !side.catalogId && errors.length > 0 ? true : undefined}
                aria-describedby={describedBy}
                onChange={(e) => dispatch({ type: 'selectModel', side: i, model: models.find((m) => m.id === e.target.value) || null })}
              >
                <option value="">{catalog.status === 'loading' ? 'Chargement…' : `Choisir un modèle… (${filtered.length})`}</option>
                {filtered.map((m) => (
                  <option key={m.id} value={m.id} disabled={other.mode === 'catalog' && other.catalogId === m.id}>{modelLabel(m)}</option>
                ))}
              </select>
            )}
          </Field>
        </>
      )}
      {provenance && <p className="text-[11px] text-slate-500">{provenance}</p>}
      {errors.length > 0 && (
        <ul id={errorsId} className="space-y-1 text-xs text-red-700">
          {errors.map((e) => (
            <li key={e} className="flex items-start gap-1.5"><AlertTriangle size={13} className="shrink-0 mt-px" aria-hidden="true" />{e}</li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-[1fr_88px] gap-2">
        <Field label="Nom affiché">{(id) => <input id={id} className={inputCls} value={side.fields.name} readOnly={readOnly} aria-describedby={describedBy} aria-invalid={!readOnly && !side.fields.name.trim() ? true : undefined} onChange={(e) => dispatch({ type: 'setSideField', side: i, patch: { name: e.target.value } })} />}</Field>
        <Field label="Millésime">{(id) => <input id={id} className={inputCls} value={side.fields.year} readOnly={readOnly} onChange={(e) => dispatch({ type: 'setSideField', side: i, patch: { year: e.target.value } })} />}</Field>
      </div>
      {side.mode === 'manual' && (
        <Field label="Photo (PNG, JPEG, WebP)" hint="Utilisée pour ce visuel uniquement, jamais envoyée sur le site.">
          {(id) => <input id={id} type="file" accept={PHOTO_TYPES.join(',')} className="block w-full text-xs" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />}
        </Field>
      )}
      {uploadError && <p className="text-xs text-red-700" role="alert">{uploadError}</p>}
      {photoState && <p className="text-[11px] text-slate-600">{photoState}</p>}
      {side.mode === 'manual' && (
        <div className="flex flex-wrap gap-2">
          {hasDraft && <SmallButton onClick={() => dispatch({ type: 'restoreDraft', side: i })}>Restaurer la saisie précédente</SmallButton>}
          <SmallButton onClick={() => dispatch({ type: 'blankSide', side: i })}>Nouvelle fiche vide</SmallButton>
        </div>
      )}
    </fieldset>
    </div>
  );
};

export const VersusPanel: React.FC<{
  draft: VersusDraft;
  data: VersusData;
  catalog: CatalogStatus;
  photoStates: [string, string];
  sideErrors: [string[], string[]];
  dispatch: React.Dispatch<StudioAction>;
  onRetryCatalog: () => void;
}> = ({ draft, data, catalog, photoStates, sideErrors, dispatch, onRetryCatalog }) => {
  const c = draft.composition;
  const setComp = (patch: Partial<Omit<VersusDraft['composition'], 'controls' | 'enabledSpecs'>>) => dispatch({ type: 'setVersusComposition', patch });
  const [a, b] = data.sides;

  return (
    <>
      <Section title="01 · Véhicules" tag="VERSUS">
        <Field label="Catégorie">
          {(id) => (
            <select id={id} className={inputCls} value={data.category} onChange={(e) => dispatch({ type: 'setVersusCategory', category: e.target.value as VersusData['category'] })}>
              <option value="SCOOTER">Scooters</option>
              <option value="MOTO">Motos</option>
            </select>
          )}
        </Field>
        <div aria-live="polite" className="text-xs">
          {catalog.status === 'loading' && <p className="flex items-center gap-1.5 text-slate-600"><Loader2 size={13} className="animate-spin" /> Chargement du catalogue…</p>}
          {catalog.status === 'ok' && <p className="text-slate-600">{catalog.models.length} fiche(s) du site disponibles (publiées, disponibles en Tunisie).</p>}
          {catalog.status === 'error' && (
            <div className="flex items-start justify-between gap-2 text-red-700">
              <p>Catalogue indisponible : {catalog.message}</p>
              <SmallButton onClick={onRetryCatalog}><RefreshCw size={13} /> Réessayer</SmallButton>
            </div>
          )}
        </div>
        <SideSource i={0} side={a} other={b} hasDraft={!!data.manualDrafts[0]} catalog={catalog} photoState={photoStates[0]} errors={sideErrors[0]} dispatch={dispatch} />
        <SmallButton onClick={() => dispatch({ type: 'swapSides' })} className="w-full"><ArrowLeftRight size={14} /> Inverser les véhicules</SmallButton>
        <SideSource i={1} side={b} other={a} hasDraft={!!data.manualDrafts[1]} catalog={catalog} photoState={photoStates[1]} errors={sideErrors[1]} dispatch={dispatch} />
      </Section>

      <Section title="02 · Caractéristiques">
        <div className="grid grid-cols-[1fr_1fr_1fr] gap-x-2 gap-y-1.5 items-center">
          <span className="text-[11px] font-semibold text-slate-500">Critère</span>
          <span className="text-[11px] font-semibold text-slate-500">A</span>
          <span className="text-[11px] font-semibold text-slate-500">B</span>
          {SPEC_DEFS.map((d) => (
            <React.Fragment key={d.key}>
              <Toggle label={`${d.label}`} checked={c.enabledSpecs[d.key]} onChange={(v) => dispatch({ type: 'toggleSpec', key: d.key, enabled: v })} />
              {[a, b].map((side, i) => (
                <input
                  key={i}
                  aria-label={`${d.label} ${i ? 'B' : 'A'} (${d.unit})`}
                  className={inputCls}
                  value={side.fields.specs[d.key]}
                  readOnly={side.mode === 'catalog'}
                  placeholder="N.C."
                  onChange={(e) => dispatch({ type: 'setSideSpec', side: i as 0 | 1, key: d.key, value: e.target.value })}
                />
              ))}
            </React.Fragment>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">Unités affichées à côté des chiffres : cc, ch, Nm, kg, L/100, DT. « 125 cm³ » ou « 2,2 L/100 km » sont normalisés à l’affichage. Valeur vide = N.C.</p>
        <Toggle label="Mise en évidence orange des valeurs comparables" checked={c.highlight} onChange={(v) => setComp({ highlight: v })} />
        <p className="text-[11px] text-slate-500">Puissance et couple : la plus élevée. Poids, consommation, prix : la plus basse, seulement entre deux fiches catalogue de même base (pesée, protocole, prix neuf). Cylindrée, égalité ou N.C. : neutre.</p>
      </Section>

      <Section title="03 · Composition">
        <Field label="Titre">{(id) => <input id={id} className={inputCls} value={c.headline} onChange={(e) => setComp({ headline: e.target.value })} />}</Field>
        <Toggle label="Sous-titre catégorie" checked={c.subtitle} onChange={(v) => setComp({ subtitle: v })} />
        <Toggle label="Millésimes" checked={c.year} onChange={(v) => setComp({ year: v })} />
        {VERSUS_CONTROLS.map((d) => (
          <Slider key={d.key} def={d} value={c.controls[d.key]} onChange={(v) => dispatch({ type: 'setVersusControl', key: d.key, value: v })} />
        ))}
        <div className="grid grid-cols-2 gap-2">
          <ColorField label="Gris des lignes" value={c.gray} onChange={(v) => setComp({ gray: v })} />
          <ColorField label="Orange" value={c.orange} onChange={(v) => setComp({ orange: v })} />
        </div>
        <Field label="Fond des lignes">
          {(id) => (
            <select id={id} className={inputCls} value={c.rowStyle} onChange={(e) => setComp({ rowStyle: e.target.value as 'full' | 'center' })}>
              <option value="full">Toute la ligne</option>
              <option value="center">Colonne centrale uniquement</option>
            </select>
          )}
        </Field>
        <Toggle label="Séparateurs verticaux fins" checked={c.dividers} onChange={(v) => setComp({ dividers: v })} />
        <Toggle label="Décorations diagonales" checked={c.decor} onChange={(v) => setComp({ decor: v })} />
      </Section>
    </>
  );
};
