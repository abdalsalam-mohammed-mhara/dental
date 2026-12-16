/** Old and new values of one audit entry. */
export default function ChangesView({ log }) {
  const keys = [...new Set([...Object.keys(log.old_values || {}), ...Object.keys(log.new_values || {})])];
  if (!keys.length) return <p className="text-sm text-slate-500">—</p>;
  const show = (v) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="w-full text-sm">
        <tbody className="divide-y divide-slate-100">
          {keys.map((k) => (
            <tr key={k}>
              <td className="py-2 pe-4 align-top font-mono text-xs text-slate-500">{k}</td>
              <td className="py-2 pe-4 align-top"><span className="num break-all rounded bg-rose-50 px-1 text-rose-700">{show(log.old_values?.[k])}</span></td>
              <td className="py-2 align-top"><span className="num break-all rounded bg-emerald-50 px-1 text-emerald-700">{show(log.new_values?.[k])}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
