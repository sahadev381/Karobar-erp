import { useState } from 'react';
import { FileSpreadsheet, Lock, ArrowRight, Table2, Calculator, Download } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

export function AuthGate() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorAction, setErrorAction] = useState<{ label: string; url: string } | null>(null);

  const handleSignIn = async () => {
    setError('');
    setErrorAction(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code = err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/unauthorized-domain') {
        const prodUrl = 'https://karobarerp.netlify.app';
        if (window.location.hostname !== 'karobarerp.netlify.app') {
          setError('Google sign-in is not enabled on this preview domain. Sign in on the production site instead:');
          setErrorAction({ label: prodUrl, url: prodUrl });
        } else {
          setError(
            `Google sign-in is blocked on "${window.location.hostname}". In the Firebase Console, go to Authentication > Settings > Authorized domains and add "${window.location.hostname}", then try again.`
          );
        }
      } else {
        setError(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white px-6 h-16 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="w-8 h-8 rounded-md bg-[#107c41] text-white flex items-center justify-center">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900">LedgerSheet</span>
        </div>
        <button
          type="button"
          onClick={handleSignIn}
          disabled={loading}
          className="px-4 py-2 text-xs font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          {loading ? 'Signing in...' : 'Sign in with Google'}
        </button>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-5">
          <p className="text-xs font-medium text-[#107c41] tracking-wide mb-3">
            Retail Operations · Spreadsheet-Native ERP
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
            Run your entire retail shop like an Excel workbook.
          </h1>
          <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-lg">
            Edit inventory, sales invoices, supplier purchase orders, and expenses directly inside fast keyboard-driven spreadsheets. Import existing .xlsx files and export full formula-ready workbooks in one click.
          </p>

          <div className="mt-8 flex flex-col sm:flex-row sm:items-center gap-3">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#107c41] hover:bg-[#0d6835] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <span>{loading ? 'Opening workspace...' : 'Open My Retail Workbook'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Lock className="w-3.5 h-3.5" />
              Private shop data, synced to cloud
            </span>
          </div>

          {error && (
            <div className="mt-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              <p>{error}</p>
              {errorAction && (
                <a
                  href={errorAction.url}
                  className="mt-1 inline-block font-semibold underline underline-offset-2 text-[#107c41] hover:text-[#0d6835]"
                >
                  {errorAction.label}
                </a>
              )}
            </div>
          )}

          <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-3 gap-6">
            <div>
              <Table2 className="w-4 h-4 text-[#107c41] mb-2" />
              <p className="text-sm font-semibold text-slate-900">7 Linked Sheets</p>
              <p className="text-xs text-slate-500 mt-0.5">Stock auto-syncs on sale & PO receipt</p>
            </div>
            <div>
              <Calculator className="w-4 h-4 text-[#107c41] mb-2" />
              <p className="text-sm font-semibold text-slate-900">Live Formulas</p>
              <p className="text-xs text-slate-500 mt-0.5">SUM, AVG, IF & live KPI references</p>
            </div>
            <div>
              <Download className="w-4 h-4 text-[#107c41] mb-2" />
              <p className="text-sm font-semibold text-slate-900">Real .xlsx I/O</p>
              <p className="text-xs text-slate-500 mt-0.5">Import spreadsheets & export formulas</p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-sm">
            <div className="h-9 bg-slate-100 border-b border-slate-200 px-3 flex items-center gap-3 text-xs font-mono text-slate-600">
              <span className="font-semibold text-slate-800 px-2 py-0.5 bg-white border border-slate-200 rounded">
                G2
              </span>
              <span className="text-slate-400">fx</span>
              <span className="text-slate-800 truncate">=ROUND(((F2-E2)/F2)*100, 1)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse font-mono tabular-nums">
                <thead>
                  <tr className="bg-slate-50 text-slate-500">
                    <th className="w-9 border-b border-r border-slate-200 py-2 font-normal" />
                    <th className="border-b border-r border-slate-200 px-3 py-2 text-left font-medium">A · SKU</th>
                    <th className="border-b border-r border-slate-200 px-3 py-2 text-left font-medium">B · Product</th>
                    <th className="border-b border-r border-slate-200 px-3 py-2 text-right font-medium">E · Cost</th>
                    <th className="border-b border-r border-slate-200 px-3 py-2 text-right font-medium">F · Sell</th>
                    <th className="border-b border-r border-slate-200 px-3 py-2 text-right font-medium">G · Margin</th>
                    <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">H · Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="bg-slate-50 border-r border-slate-200 text-center text-slate-400 py-2.5">1</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-slate-700">BEV-101</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 font-sans text-slate-900">Organic Arabica Coffee</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right text-slate-700">NRS 720.00</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right text-slate-900">NRS 1,450.00</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right bg-[#e6f4ec] ring-2 ring-inset ring-[#107c41] text-[#107c41] font-semibold">50.3%</td>
                    <td className="px-3 py-2.5 text-right text-slate-900">42</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 border-r border-slate-200 text-center text-slate-400 py-2.5">2</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-slate-700">KIT-204</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 font-sans text-slate-900">Stoneware Mug Set</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right text-slate-700">NRS 1,100.00</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right text-slate-900">NRS 2,400.00</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right text-slate-700">54.2%</td>
                    <td className="px-3 py-2.5 text-right text-amber-700 font-medium">8</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 border-r border-slate-200 text-center text-slate-400 py-2.5">3</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-slate-700">PAN-308</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 font-sans text-slate-900">Extra Virgin Olive Oil</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right text-slate-700">NRS 850.00</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right text-slate-900">NRS 1,790.00</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right text-slate-700">52.5%</td>
                    <td className="px-3 py-2.5 text-right text-slate-900">26</td>
                  </tr>
                  <tr>
                    <td className="bg-slate-50 border-r border-slate-200 text-center text-slate-400 py-2.5">4</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-slate-700">SNK-412</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 font-sans text-slate-900">Dark Chocolate Bar</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right text-slate-700">NRS 185.00</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right text-slate-900">NRS 450.00</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right text-slate-700">58.9%</td>
                    <td className="px-3 py-2.5 text-right text-red-700 font-medium">0</td>
                  </tr>
                  <tr className="bg-slate-50 font-semibold text-slate-900">
                    <td className="border-r border-slate-200 text-center text-slate-400 py-2.5">Σ</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 font-sans">4 SKUs</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 font-sans text-slate-500 font-normal">Workbook totals</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right">NRS 61,140.00</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right">NRS 1,26,640.00</td>
                    <td className="border-r border-slate-200 px-3 py-2.5 text-right">51.7%</td>
                    <td className="px-3 py-2.5 text-right">76</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="bg-slate-100 border-t border-slate-200 px-3 py-1.5 flex items-center gap-1 text-xs font-medium text-slate-600">
              <span className="px-2.5 py-1 text-slate-500">Dashboard</span>
              <span className="px-2.5 py-1 bg-white text-[#107c41] border-t-2 border-t-[#107c41] rounded-b">Inventory</span>
              <span className="px-2.5 py-1 text-slate-500">Sales</span>
              <span className="px-2.5 py-1 text-slate-500">Purchases</span>
              <span className="px-2.5 py-1 text-slate-500">Expenses</span>
              <span className="px-2.5 py-1 text-slate-500">Formulas</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
