import type { MeasureKind } from './readings'

/**
 * The pick-lists behind the consultation plan's dropdowns: diagnoses,
 * medications, investigations and care-plan activities.
 *
 * Why a hand-written list and not a terminology server: the doctor app has to
 * work on a phone in a clinic with no signal, and the whole point of these
 * lists is that the first three taps of a consultation stop being typing. A
 * Nigerian general clinic sees the same thirty-odd presentations most days, so
 * a short curated list beats a complete one nobody can scroll.
 *
 * EVERYTHING HERE IS A STARTING POINT, NOT A PRESCRIPTION. Every field a pick
 * fills stays editable, and the screens that use these say so on the surface.
 * The regimens are the ordinary published adult ones, which is what makes them
 * safe to show a prescriber and unsafe to apply without one reading them:
 * nothing here knows the patient's weight, kidney function, pregnancy status
 * or allergies.
 *
 * `search` is the extra words somebody might type that are not in the label --
 * brand names, old names, abbreviations. It is never shown.
 */

export interface Diagnosis {
  label: string
  /** ICD-10, shown in mono beside the label and written into the field. */
  code: string
  search?: string
}

export interface DrugPreset {
  label: string
  /** Prefills the dose field. */
  dose: string
  /** Prefills the "how often" field. */
  frequency: string
  /** Prefills the duration field. Null where a duration makes no sense. */
  days: number | null
  /** Shown under the row in the picker: route, or the caution that matters. */
  note?: string
  search?: string
}

export interface Investigation {
  label: string
  /** Groups the picker. */
  group: 'Blood' | 'Urine & stool' | 'Imaging' | 'Cardiac' | 'Screening' | 'Other'
  search?: string
}

export interface ActivityPreset {
  label: string
  group: ActivityGroup
  /**
   * The reading this task collects, where it collects one. A task with a
   * measure asks the patient for a number rather than a tick, so picking
   * "Check blood pressure" here wires up the same entry the vitals tracker
   * uses instead of creating a second, unrelated checkbox.
   */
  measure?: MeasureKind
}

export type ActivityGroup =
  | 'Medication' | 'Monitoring' | 'Activity' | 'Diet' | 'Lifestyle' | 'Wound & recovery'

/** The order the groups appear in. */
export const ACTIVITY_GROUPS: ActivityGroup[] = [
  'Medication', 'Monitoring', 'Activity', 'Diet', 'Lifestyle', 'Wound & recovery',
]

// ── diagnoses ─────────────────────────────────────────────────────────────────

export const DIAGNOSES: Diagnosis[] = [
  { label: 'Uncomplicated malaria',            code: 'B54',    search: 'fever parasite' },
  { label: 'Severe malaria',                   code: 'B50.0',  search: 'complicated cerebral' },
  { label: 'Typhoid fever',                    code: 'A01.0',  search: 'enteric salmonella widal' },
  { label: 'Upper respiratory tract infection',code: 'J06.9',  search: 'urti cold catarrh' },
  { label: 'Pneumonia',                        code: 'J18.9',  search: 'chest infection' },
  { label: 'Acute gastroenteritis',            code: 'A09',    search: 'diarrhoea vomiting' },
  { label: 'Essential hypertension',           code: 'I10',    search: 'high blood pressure htn' },
  { label: 'Type 2 diabetes mellitus',         code: 'E11',    search: 'dm sugar' },
  { label: 'Peptic ulcer disease',             code: 'K27',    search: 'pud ulcer' },
  { label: 'Dyspepsia',                        code: 'K30',    search: 'indigestion heartburn' },
  { label: 'Urinary tract infection',          code: 'N39.0',  search: 'uti cystitis' },
  { label: 'Anaemia',                          code: 'D64.9',  search: 'low blood pcv' },
  { label: 'Sickle cell disease',              code: 'D57.1',  search: 'ss scd crisis' },
  { label: 'Asthma',                           code: 'J45',    search: 'wheeze' },
  { label: 'Allergic rhinitis',                code: 'J30.9',  search: 'hay fever sneezing' },
  { label: 'Tonsillitis',                      code: 'J03.9',  search: 'sore throat' },
  { label: 'Otitis media',                     code: 'H66.9',  search: 'ear infection' },
  { label: 'Conjunctivitis',                   code: 'H10.9',  search: 'apollo red eye' },
  { label: 'Osteoarthritis',                   code: 'M19.9',  search: 'joint pain knee' },
  { label: 'Low back pain',                    code: 'M54.5',  search: 'waist pain lumbago' },
  { label: 'Migraine',                         code: 'G43.9',  search: 'headache' },
  { label: 'Pulmonary tuberculosis',           code: 'A15.0',  search: 'tb cough' },
  { label: 'HIV disease',                      code: 'B24',    search: 'retroviral' },
  { label: 'Hepatitis B',                      code: 'B16.9',  search: 'hbsag liver' },
  { label: 'Intestinal helminthiasis',         code: 'B83.9',  search: 'worms deworming' },
  { label: 'Dermatitis',                       code: 'L30.9',  search: 'eczema rash' },
  { label: 'Tinea (fungal skin infection)',    code: 'B35.9',  search: 'ringworm fungus' },
  { label: 'Pelvic inflammatory disease',      code: 'N73.9',  search: 'pid' },
  { label: 'Anxiety disorder',                 code: 'F41.9',  search: 'panic' },
  { label: 'Depressive episode',               code: 'F32.9',  search: 'depression low mood' },
  { label: 'Antenatal care',                   code: 'Z34.9',  search: 'pregnancy anc booking' },
  { label: 'Protein-energy malnutrition',      code: 'E46',    search: 'undernutrition' },
  { label: 'Heart failure',                    code: 'I50.9',  search: 'ccf cardiac' },
  { label: 'Stroke',                           code: 'I64',    search: 'cva' },
  { label: 'Chronic kidney disease',           code: 'N18.9',  search: 'ckd renal' },
  { label: 'General medical examination',      code: 'Z00.0',  search: 'check up screening' },
]

// ── medications ───────────────────────────────────────────────────────────────

export const DRUGS: DrugPreset[] = [
  // Antimalarials
  { label: 'Artemether/Lumefantrine 20/120 mg', dose: '4 tablets', frequency: 'Twice daily', days: 3,
    note: 'Oral, with a fatty meal', search: 'coartem al act' },
  { label: 'Artesunate injection', dose: '2.4 mg/kg', frequency: 'At 0, 12 and 24 hours, then daily', days: 3,
    note: 'IV or IM — severe malaria. Weight-based: confirm the weight', search: 'severe' },
  { label: 'Dihydroartemisinin/Piperaquine', dose: '1 tablet per 10 kg', frequency: 'Once daily', days: 3,
    note: 'Oral. Weight-based', search: 'dhp p-alaxin' },
  // Analgesia and antipyretics
  { label: 'Paracetamol 500 mg', dose: '1 g (2 tablets)', frequency: 'Every 8 hours', days: 5,
    note: 'Oral. Maximum 4 g in 24 hours', search: 'panadol acetaminophen' },
  { label: 'Ibuprofen 400 mg', dose: '400 mg', frequency: 'Three times daily', days: 5,
    note: 'Oral, after food. Avoid in ulcer or kidney disease', search: 'nsaid brufen' },
  { label: 'Diclofenac 50 mg', dose: '50 mg', frequency: 'Twice daily', days: 5,
    note: 'Oral, after food', search: 'voltaren nsaid' },
  { label: 'Tramadol 50 mg', dose: '50 mg', frequency: 'Three times daily', days: 3,
    note: 'Oral. Controlled — shortest course that works', search: 'opioid' },
  { label: 'Hyoscine butylbromide 10 mg', dose: '10 mg', frequency: 'Three times daily', days: 3,
    note: 'Oral — colic and cramps', search: 'buscopan antispasmodic' },
  // Antibiotics and antimicrobials
  { label: 'Amoxicillin 500 mg', dose: '500 mg', frequency: 'Three times daily', days: 5,
    note: 'Oral. Check penicillin allergy', search: 'penicillin' },
  { label: 'Amoxicillin/Clavulanate 625 mg', dose: '625 mg', frequency: 'Twice daily', days: 7,
    note: 'Oral. Check penicillin allergy', search: 'augmentin co-amoxiclav' },
  { label: 'Azithromycin 500 mg', dose: '500 mg', frequency: 'Once daily', days: 3, note: 'Oral', search: 'zithromax macrolide' },
  { label: 'Erythromycin 500 mg', dose: '500 mg', frequency: 'Four times daily', days: 7, note: 'Oral', search: 'macrolide' },
  { label: 'Ciprofloxacin 500 mg', dose: '500 mg', frequency: 'Twice daily', days: 5,
    note: 'Oral. Not in pregnancy or childhood', search: 'quinolone cipro' },
  { label: 'Ceftriaxone 1 g', dose: '1 g', frequency: 'Once daily', days: 5,
    note: 'IV or IM. Check penicillin allergy', search: 'cephalosporin rocephin' },
  { label: 'Metronidazole 400 mg', dose: '400 mg', frequency: 'Three times daily', days: 7,
    note: 'Oral. No alcohol', search: 'flagyl anaerobe' },
  { label: 'Cotrimoxazole 960 mg', dose: '960 mg', frequency: 'Twice daily', days: 5,
    note: 'Oral. Check sulphonamide allergy', search: 'septrin tmp-smx' },
  { label: 'Doxycycline 100 mg', dose: '100 mg', frequency: 'Twice daily', days: 7,
    note: 'Oral. Not in pregnancy or under 8 years', search: 'tetracycline' },
  { label: 'Fluconazole 150 mg', dose: '150 mg', frequency: 'Single dose', days: 1,
    note: 'Oral — vaginal candidiasis', search: 'antifungal diflucan' },
  { label: 'Clotrimazole 1% cream', dose: 'Apply thinly', frequency: 'Twice daily', days: 14,
    note: 'Topical', search: 'antifungal canesten' },
  { label: 'Albendazole 400 mg', dose: '400 mg', frequency: 'Single dose', days: 1,
    note: 'Oral — deworming', search: 'worm anthelmintic' },
  // Rehydration
  { label: 'Oral rehydration salts (ORS)', dose: '1 sachet in 1 litre of clean water', frequency: 'After each loose stool', days: 3,
    note: 'Oral', search: 'ors salt sugar diarrhoea' },
  { label: 'Zinc sulphate 20 mg', dose: '20 mg', frequency: 'Once daily', days: 10,
    note: 'Oral — alongside ORS in diarrhoea', search: 'diarrhoea' },
  // Cardiovascular
  { label: 'Amlodipine 5 mg', dose: '5 mg', frequency: 'Once daily', days: 30, note: 'Oral', search: 'ccb norvasc bp' },
  { label: 'Lisinopril 10 mg', dose: '10 mg', frequency: 'Once daily', days: 30,
    note: 'Oral. Not in pregnancy. Check creatinine', search: 'ace inhibitor bp' },
  { label: 'Losartan 50 mg', dose: '50 mg', frequency: 'Once daily', days: 30,
    note: 'Oral. Not in pregnancy', search: 'arb bp' },
  { label: 'Hydrochlorothiazide 25 mg', dose: '25 mg', frequency: 'Once daily', days: 30,
    note: 'Oral, in the morning. Check electrolytes', search: 'hctz thiazide diuretic bp' },
  { label: 'Nifedipine retard 20 mg', dose: '20 mg', frequency: 'Twice daily', days: 30, note: 'Oral', search: 'ccb bp' },
  { label: 'Atenolol 50 mg', dose: '50 mg', frequency: 'Once daily', days: 30,
    note: 'Oral. Caution in asthma', search: 'beta blocker bp' },
  { label: 'Aspirin 75 mg', dose: '75 mg', frequency: 'Once daily', days: 30,
    note: 'Oral, after food', search: 'antiplatelet cardioprotective' },
  { label: 'Atorvastatin 20 mg', dose: '20 mg', frequency: 'At night', days: 30, note: 'Oral', search: 'statin lipid cholesterol' },
  // Endocrine
  { label: 'Metformin 500 mg', dose: '500 mg', frequency: 'Twice daily, with meals', days: 30,
    note: 'Oral. Check creatinine', search: 'diabetes sugar glucophage' },
  { label: 'Glibenclamide 5 mg', dose: '5 mg', frequency: 'Once daily, before breakfast', days: 30,
    note: 'Oral. Hypoglycaemia risk', search: 'diabetes sulphonylurea' },
  // Gastro
  { label: 'Omeprazole 20 mg', dose: '20 mg', frequency: 'Once daily, before food', days: 14,
    note: 'Oral', search: 'ppi ulcer reflux' },
  { label: 'Magnesium trisilicate', dose: '10 mL', frequency: 'Three times daily', days: 7,
    note: 'Oral suspension — antacid', search: 'antacid' },
  // Respiratory and allergy
  { label: 'Salbutamol inhaler 100 mcg', dose: '2 puffs', frequency: 'As needed, up to four times daily', days: 30,
    note: 'Inhaled. Show the patient the technique', search: 'ventolin asthma reliever' },
  { label: 'Beclometasone inhaler 100 mcg', dose: '2 puffs', frequency: 'Twice daily', days: 30,
    note: 'Inhaled preventer. Rinse the mouth after', search: 'asthma steroid preventer' },
  { label: 'Prednisolone 5 mg', dose: '30 mg', frequency: 'Once daily, in the morning', days: 5,
    note: 'Oral, after food. Short course', search: 'steroid' },
  { label: 'Cetirizine 10 mg', dose: '10 mg', frequency: 'Once daily', days: 7, note: 'Oral', search: 'antihistamine allergy' },
  { label: 'Chlorpheniramine 4 mg', dose: '4 mg', frequency: 'At night', days: 5,
    note: 'Oral. Causes drowsiness', search: 'piriton antihistamine' },
  // Haematinics and supplements
  { label: 'Ferrous sulphate 200 mg', dose: '200 mg', frequency: 'Three times daily', days: 30,
    note: 'Oral, after food', search: 'iron anaemia haematinic' },
  { label: 'Folic acid 5 mg', dose: '5 mg', frequency: 'Once daily', days: 30, note: 'Oral', search: 'anaemia pregnancy' },
  { label: 'Multivitamin', dose: '1 tablet', frequency: 'Once daily', days: 30, note: 'Oral', search: 'vitamin supplement' },
  { label: 'Vitamin C 100 mg', dose: '100 mg', frequency: 'Once daily', days: 30, note: 'Oral', search: 'ascorbic' },
  { label: 'Tetanus toxoid 0.5 mL', dose: '0.5 mL', frequency: 'Single dose', days: null,
    note: 'IM. Check the immunisation history', search: 'tt vaccine wound' },
]

// ── investigations ────────────────────────────────────────────────────────────

export const INVESTIGATIONS: Investigation[] = [
  { label: 'Malaria rapid diagnostic test (RDT)', group: 'Blood', search: 'mrdt malaria' },
  { label: 'Blood film for malaria parasites',    group: 'Blood', search: 'mp thick thin' },
  { label: 'Full blood count',                    group: 'Blood', search: 'fbc cbc' },
  { label: 'Packed cell volume',                  group: 'Blood', search: 'pcv haematocrit' },
  { label: 'Widal test',                          group: 'Blood', search: 'typhoid' },
  { label: 'Blood culture and sensitivity',       group: 'Blood', search: 'bcs sepsis' },
  { label: 'Fasting blood sugar',                 group: 'Blood', search: 'fbs glucose' },
  { label: 'Random blood sugar',                  group: 'Blood', search: 'rbs glucose' },
  { label: 'Glycated haemoglobin (HbA1c)',        group: 'Blood', search: 'a1c diabetes' },
  { label: 'Oral glucose tolerance test',         group: 'Blood', search: 'ogtt' },
  { label: 'Electrolytes, urea and creatinine',   group: 'Blood', search: 'eucr e/u/cr renal kidney' },
  { label: 'Liver function tests',                group: 'Blood', search: 'lft alt ast' },
  { label: 'Lipid profile',                       group: 'Blood', search: 'cholesterol triglyceride' },
  { label: 'Serum uric acid',                     group: 'Blood', search: 'gout' },
  { label: 'Thyroid function tests',              group: 'Blood', search: 'tft tsh t4' },
  { label: 'Erythrocyte sedimentation rate',      group: 'Blood', search: 'esr' },
  { label: 'C-reactive protein',                  group: 'Blood', search: 'crp inflammation' },
  { label: 'Blood group and rhesus',              group: 'Blood', search: 'abo rh' },
  { label: 'Haemoglobin genotype',                group: 'Blood', search: 'genotype electrophoresis sickle aa as ss' },

  { label: 'Urinalysis',                          group: 'Urine & stool', search: 'dipstick urine' },
  { label: 'Urine microscopy, culture and sensitivity', group: 'Urine & stool', search: 'mcs uti' },
  { label: 'Urine pregnancy test',                group: 'Urine & stool', search: 'hcg beta pregnancy' },
  { label: 'Stool microscopy',                    group: 'Urine & stool', search: 'ova parasite worms' },
  { label: 'Stool occult blood',                  group: 'Urine & stool', search: 'fob' },

  { label: 'Chest X-ray',                         group: 'Imaging', search: 'cxr chest radiograph' },
  { label: 'Abdominal ultrasound',                group: 'Imaging', search: 'uss scan abdomen' },
  { label: 'Pelvic ultrasound',                   group: 'Imaging', search: 'uss scan pelvis' },
  { label: 'Obstetric ultrasound',                group: 'Imaging', search: 'uss scan pregnancy dating' },
  { label: 'Plain X-ray of a limb or joint',      group: 'Imaging', search: 'radiograph fracture' },
  { label: 'CT scan',                             group: 'Imaging', search: 'computed tomography' },
  { label: 'MRI',                                 group: 'Imaging', search: 'magnetic resonance' },

  { label: 'Electrocardiogram (ECG)',             group: 'Cardiac', search: 'ekg heart' },
  { label: 'Echocardiography',                    group: 'Cardiac', search: 'echo heart scan' },

  { label: 'HIV screening',                       group: 'Screening', search: 'retroviral rvs' },
  { label: 'Hepatitis B surface antigen',         group: 'Screening', search: 'hbsag' },
  { label: 'Hepatitis C antibody',                group: 'Screening', search: 'hcv' },
  { label: 'VDRL',                                group: 'Screening', search: 'syphilis' },
  { label: 'Sputum GeneXpert MTB/RIF',            group: 'Screening', search: 'tb tuberculosis' },
  { label: 'Sputum AFB microscopy',               group: 'Screening', search: 'tb zn ziehl' },
  { label: 'Cervical smear (Pap)',                group: 'Screening', search: 'pap cytology' },
  { label: 'Prostate-specific antigen',           group: 'Screening', search: 'psa prostate' },
  { label: 'Mammography',                         group: 'Screening', search: 'breast' },

  { label: 'Wound swab, culture and sensitivity', group: 'Other', search: 'swab mcs' },
  { label: 'High vaginal swab',                   group: 'Other', search: 'hvs' },
  { label: 'Spirometry',                          group: 'Other', search: 'lung function asthma' },
]

// ── care-plan activities ──────────────────────────────────────────────────────

export const ACTIVITIES: ActivityPreset[] = [
  { label: 'Take medication as prescribed',    group: 'Medication' },
  { label: 'Take the morning dose',            group: 'Medication' },
  { label: 'Take the night dose',              group: 'Medication' },
  { label: 'Collect your refill',              group: 'Medication' },

  { label: 'Check blood pressure',             group: 'Monitoring', measure: 'bp' },
  { label: 'Check blood sugar',                group: 'Monitoring', measure: 'blood_sugar' },
  { label: 'Check your weight',                group: 'Monitoring', measure: 'weight' },
  { label: 'Check your temperature',           group: 'Monitoring', measure: 'temperature' },
  { label: 'Check your pulse',                 group: 'Monitoring', measure: 'pulse' },
  { label: 'Record symptoms',                  group: 'Monitoring' },
  { label: 'Check your feet for sores',        group: 'Monitoring' },

  { label: 'Walk for 30 minutes',              group: 'Activity' },
  { label: 'Light exercise for 20 minutes',    group: 'Activity' },
  { label: 'Physiotherapy exercises',          group: 'Activity' },
  { label: 'Breathing exercises',              group: 'Activity' },
  { label: 'Stand and stretch every hour',     group: 'Activity' },

  { label: 'Drink 2 litres of water',          group: 'Diet' },
  { label: 'Cut down on salt',                 group: 'Diet' },
  { label: 'No added sugar',                   group: 'Diet' },
  { label: 'Eat fruit or vegetables with each meal', group: 'Diet' },
  { label: 'Eat at regular times',             group: 'Diet' },

  { label: 'Stop smoking',                     group: 'Lifestyle' },
  { label: 'No alcohol',                       group: 'Lifestyle' },
  { label: 'Sleep 7 to 8 hours',               group: 'Lifestyle' },
  { label: 'Keep to your appointments',        group: 'Lifestyle' },

  { label: 'Change the dressing',              group: 'Wound & recovery' },
  { label: 'Keep the wound dry',               group: 'Wound & recovery' },
  { label: 'Elevate the leg',                  group: 'Wound & recovery' },
  { label: 'Use the crutches as shown',        group: 'Wound & recovery' },
]

// ── searching ─────────────────────────────────────────────────────────────────

/**
 * Case-insensitive match over the label plus the hidden `search` words.
 *
 * Every term in the query has to appear somewhere, in any order, so "amox 625"
 * and "625 amox" both find the co-amoxiclav row -- which is how somebody
 * actually types a drug they already know the name of.
 */
export function matches(item: { label: string; code?: string; search?: string }, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const hay = `${item.label} ${item.code ?? ''} ${item.search ?? ''}`.toLowerCase()
  return q.split(/\s+/).every(term => hay.includes(term))
}

export function filterList<T extends { label: string; code?: string; search?: string }>(
  list: T[], query: string,
): T[] {
  return query.trim() ? list.filter(x => matches(x, query)) : list
}

/** Groups a filtered list, dropping groups the filter emptied. */
export function groupBy<T, G extends string>(list: T[], groups: G[], of: (x: T) => G): { group: G; items: T[] }[] {
  return groups
    .map(group => ({ group, items: list.filter(x => of(x) === group) }))
    .filter(g => g.items.length > 0)
}
