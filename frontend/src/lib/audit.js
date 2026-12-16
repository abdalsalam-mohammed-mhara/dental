/** "prescription.allergy_overridden" → "وصفة: حفظ رغم تنبيه الحساسية". Unknown codes are shown as they are. */
export function auditLabel(t, action) {
  const [entity, ...verb] = action.split('.');
  const e = t(`aue_${entity}`);
  const v = t(`auv_${verb.join('_')}`);
  return e.startsWith('aue_') || v.startsWith('auv_') ? action : `${e}: ${v}`;
}

export const auditTone = (action) => (/void|deleted|cancel|revoked|disabled|overridden/.test(action) ? 'red' : /viewed/.test(action) ? 'blue' : 'brand');
