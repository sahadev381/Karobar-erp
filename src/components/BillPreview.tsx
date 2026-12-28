import {
  BillTemplate,
  CurrencyCode,
  Customer,
  DateDisplayMode,
  Sale,
  formatMoney,
} from '../types/erp';
import { amountInWordsNrs, formatBsShort } from '../lib/nepaliDate';
import { useLanguage } from '../context/LanguageContext';

interface BillPreviewProps {
  template: BillTemplate;
  sale?: Sale;
  sales?: Sale[];
  customer?: Customer;
  currency: CurrencyCode;
  dateMode?: DateDisplayMode;
  compactThermal?: boolean;
}

function QrPattern({ seed, accent }: { seed: string; accent: string }) {
  // Deterministic lightweight visual QR graphic representing merchant payment ID
  const size = 9;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const cells: { x: number; y: number }[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const isCorner =
        (x < 3 && y < 3) || (x >= size - 3 && y < 3) || (x < 3 && y >= size - 3);
      if (isCorner) {
        const edge =
          x === 0 || y === 0 || x === 2 || y === 2 ||
          x === size - 1 || y === size - 1 || x === size - 3 || y === size - 3 ||
          (x === 1 && y === 1) || (x === size - 2 && y === 1) || (x === 1 && y === size - 2);
        if (edge) cells.push({ x, y });
      } else {
        const bit = ((hash >>> ((x * 7 + y * 13) % 31)) ^ (x + y * 3)) & 1;
        if (bit === 1) cells.push({ x, y });
      }
    }
  }

  return (
    <svg
      width="56"
      height="56"
      viewBox={`0 0 ${size} ${size}`}
      className="shrink-0 bg-white p-1 border border-slate-200 rounded"
      aria-hidden="true"
    >
      {cells.map((c, idx) => (
        <rect key={idx} x={c.x} y={c.y} width="1" height="1" fill={accent} />
      ))}
    </svg>
  );
}

export function BillPreview({
  template,
  sale,
  sales,
  customer,
  currency,
  dateMode = 'ad_bs',
  compactThermal = false,
}: BillPreviewProps) {
  const { t } = useLanguage();
  const lines = sales && sales.length > 0 ? sales : sale ? [sale] : [];
  if (lines.length === 0) return null;

  const head = lines[0];
  const isThermal58 = template.paperSize === '58mm';
  const isThermal80 = template.paperSize === '80mm';
  const isThermal = isThermal58 || isThermal80;
  const accent = /^#[0-9a-fA-F]{6}$/.test(template.accentColor) ? template.accentColor : '#107c41';

  const subtotal = lines.reduce((acc, s) => acc + s.qty * s.unitPrice, 0);
  const discount = lines.reduce((acc, s) => acc + s.discount, 0);
  const taxAmount = lines.reduce((acc, s) => acc + s.taxAmount, 0);
  const grandTotal = lines.reduce((acc, s) => acc + s.totalAmount, 0);
  const bsDate = formatBsShort(head.date);
  const showQr = Boolean(template.qrPaymentId?.trim()) && !compactThermal;

  const dateLabel =
    dateMode === 'bs' ? bsDate : dateMode === 'ad' ? head.date : `${head.date} (${bsDate})`;

  if (isThermal) {
    return (
      <div
        className={`bg-white text-slate-900 border border-slate-200 mx-auto font-mono shadow-sm print:shadow-none print:border-0 ${
          isThermal58
            ? compactThermal
              ? 'w-[220px] p-2 text-[9.5px] leading-tight'
              : 'w-[240px] p-3 text-[10.5px]'
            : compactThermal
            ? 'w-[290px] p-2.5 text-[10.5px] leading-tight'
            : 'w-[310px] p-4 text-[11.5px]'
        }`}
      >
        <div className={`text-center border-b border-dashed border-slate-400 ${compactThermal ? 'pb-1.5' : 'pb-2.5'}`}>
          <div
            className={`font-sans font-bold leading-tight ${compactThermal ? 'text-xs' : 'text-sm'}`}
            style={{ color: accent }}
          >
            {template.shopName}
          </div>
          {!compactThermal && template.tagline && (
            <div className="font-sans text-[10px] text-slate-600 mt-0.5">{template.tagline}</div>
          )}
          {template.address && (
            <div className="font-sans text-[10px] text-slate-600 mt-0.5">{template.address}</div>
          )}
          {template.phone && (
            <div className="text-[10px] text-slate-600">
              {t('फोन:', 'Tel:')} {template.phone}
            </div>
          )}
          {template.showPanVat && template.panVatNo && (
            <div className="text-[10px] font-semibold text-slate-800 mt-0.5">
              PAN/VAT: {template.panVatNo}
            </div>
          )}
          <div
            className={`${compactThermal ? 'mt-1 pt-1 text-[10px]' : 'mt-2 pt-1.5 text-[11px]'} border-t border-dotted border-slate-300 font-sans font-bold tracking-wider uppercase text-slate-900`}
          >
            {template.invoiceTitle}
          </div>
        </div>

        <div className={`${compactThermal ? 'py-1' : 'py-2'} border-b border-dashed border-slate-400 space-y-0.5`}>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">{t('बिल नं:', 'Bill No:')}</span>
            <span className="font-semibold">{head.invoiceNo}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">{t('मिति:', 'Date:')}</span>
            <span className="text-right">{dateLabel}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">{t('ग्राहक:', 'Customer:')}</span>
            <span className="font-sans text-right truncate max-w-[150px]">{head.customerName}</span>
          </div>
          {template.showCustomerPhone && customer?.phone && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">{t('फोन:', 'Phone:')}</span>
              <span>{customer.phone}</span>
            </div>
          )}
        </div>

        <div className={`${compactThermal ? 'py-1 space-y-1' : 'py-2 space-y-1.5'} border-b border-dashed border-slate-400`}>
          <div className="flex justify-between font-bold pb-0.5 border-b border-dotted border-slate-300">
            <span>{t('सामान', 'Item')}</span>
            <span>{t('रकम', 'Amt')}</span>
          </div>
          {lines.map((line) => {
            const lineAmt = line.qty * line.unitPrice;
            if (compactThermal) {
              return (
                <div key={line.id} className="flex items-start justify-between gap-1.5 tabular-nums">
                  <div className="min-w-0">
                    <span className="font-sans font-medium text-slate-900">{line.productName}</span>
                    <span className="text-slate-500 ml-1">
                      ({line.qty}×{Math.round(line.unitPrice)})
                    </span>
                  </div>
                  <span className="font-semibold text-slate-900 shrink-0">
                    {lineAmt.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </span>
                </div>
              );
            }
            return (
              <div key={line.id}>
                <div className="font-sans font-medium text-slate-900 leading-snug">{line.productName}</div>
                <div className="flex justify-between text-slate-700 mt-0.5 tabular-nums">
                  <span>
                    {template.showSku ? `${line.sku} · ` : ''}
                    {line.qty} × {formatMoney(line.unitPrice, currency)}
                  </span>
                  <span className="font-semibold text-slate-900">{formatMoney(lineAmt, currency)}</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className={`${compactThermal ? 'py-1' : 'py-2'} border-b border-dashed border-slate-400 space-y-0.5 tabular-nums`}>
          <div className="flex justify-between">
            <span className="text-slate-600">{t('उप-जम्मा', 'Subtotal')}</span>
            <span>{formatMoney(subtotal, currency)}</span>
          </div>
          {template.showDiscount && discount > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-600">{t('छुट', 'Discount')}</span>
              <span>−{formatMoney(discount, currency)}</span>
            </div>
          )}
          {template.showTax && (
            <div className="flex justify-between">
              <span className="text-slate-600">{t('भ्याट / कर', 'VAT / Tax')}</span>
              <span>{formatMoney(taxAmount, currency)}</span>
            </div>
          )}
          <div
            className={`flex justify-between font-bold border-t border-slate-300 ${
              compactThermal ? 'text-[11px] pt-1 mt-0.5' : 'text-xs pt-1.5 mt-1'
            }`}
            style={{ color: accent }}
          >
            <span>{t('कुल जम्मा', 'NET TOTAL')}</span>
            <span>{formatMoney(grandTotal, currency)}</span>
          </div>
          {template.showPaymentMethod && (
            <div className="flex justify-between text-[10px] text-slate-600 pt-0.5">
              <span>{t('भुक्तानी', 'Payment')}</span>
              <span>
                {head.paymentMethod} ({head.status})
              </span>
            </div>
          )}
        </div>

        {showQr && (
          <div className="py-2.5 border-b border-dashed border-slate-400 flex items-center gap-2.5 justify-center">
            <QrPattern seed={template.qrPaymentId!} accent={accent} />
            <div className="font-sans text-[9.5px] leading-snug text-slate-700">
              <div className="font-semibold text-slate-900">
                {template.qrLabel || t('स्क्यान / अनलाइन भुक्तानी', 'Scan / Pay Online')}
              </div>
              <div className="font-mono text-[9px] break-all">{template.qrPaymentId}</div>
            </div>
          </div>
        )}

        {!compactThermal && template.showSignature && (
          <div className="pt-6 text-right">
            <div className="inline-block border-t border-slate-400 pt-1 text-[9.5px] font-sans text-slate-600">
              {t('अधिकृत हस्ताक्षर', 'Authorized Signatory')}
            </div>
          </div>
        )}
        <div className={`${compactThermal ? 'pt-1.5' : 'pt-3'} text-center font-sans space-y-0.5`}>
          {template.footerNote && (
            <p className={`${compactThermal ? 'text-[9.5px]' : 'text-[10.5px]'} font-medium text-slate-800`}>
              {template.footerNote}
            </p>
          )}
          {!compactThermal && template.showTerms && template.termsNote && (
            <p className="text-[9.5px] text-slate-500 leading-snug">{template.termsNote}</p>
          )}
          {compactThermal && (
            <div className="pt-2 text-[9px] font-mono text-slate-400 tracking-widest">
              - - - - - - - - - -
            </div>
          )}
        </div>
      </div>
    );
  }

  // A4 Tax Invoice Layout
  return (
    <div className="bg-white text-slate-900 border border-slate-200 mx-auto w-full max-w-[680px] p-8 shadow-sm print:shadow-none print:border-0 print:max-w-none print:p-6">
      <div className="h-1.5 w-full rounded-sm mb-6" style={{ backgroundColor: accent }} />

      <div className="flex items-start justify-between gap-6 border-b border-slate-200 pb-5">
        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-tight" style={{ color: accent }}>
            {template.shopName}
          </h2>
          {template.tagline && <p className="text-xs text-slate-600">{template.tagline}</p>}
          {template.address && <p className="text-xs text-slate-600">{template.address}</p>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600">
            {template.phone && <span>{t('फोन:', 'Phone:')} {template.phone}</span>}
            {template.email && <span>{t('इमेल:', 'Email:')} {template.email}</span>}
          </div>
          {template.showPanVat && template.panVatNo && (
            <p className="text-xs font-mono font-semibold text-slate-800 pt-1">
              {t('पान / भ्याट नं:', 'PAN / VAT No:')} {template.panVatNo}
            </p>
          )}
        </div>

        <div className="text-right shrink-0 space-y-1">
          <div className="text-base font-bold tracking-wider uppercase text-slate-900">
            {template.invoiceTitle}
          </div>
          <div className="text-xs font-mono text-slate-700">
            {t('बिल नं:', 'Bill No:')} <span className="font-semibold text-slate-900">{head.invoiceNo}</span>
          </div>
          {dateMode !== 'bs' && (
            <div className="text-xs font-mono text-slate-600">{t('मिति (ई.सं.):', 'Date (AD):')} {head.date}</div>
          )}
          {dateMode !== 'ad' && (
            <div className="text-xs font-mono text-slate-600">{t('मिति (वि.सं.):', 'Miti (BS):')} {bsDate}</div>
          )}
          {template.showPaymentMethod && (
            <div className="text-xs text-slate-600">
              {head.paymentMethod} · <span className="font-semibold text-slate-800">{head.status}</span>
            </div>
          )}
        </div>
      </div>

      <div className="py-4 flex items-start justify-between gap-6 text-xs">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold mb-1">{t('बिल प्राप्तकर्ता', 'Billed To')}</p>
          <p className="text-sm font-semibold text-slate-900">{head.customerName}</p>
          {template.showCustomerPhone && customer?.phone && (
            <p className="font-mono text-slate-600 mt-0.5">{t('फोन:', 'Tel:')} {customer.phone}</p>
          )}
          {customer?.email && <p className="text-slate-500">{customer.email}</p>}
        </div>
        <div className="text-right text-[11px] text-slate-500">
          {lines.length} {t('वटा सामान', lines.length === 1 ? 'line item' : 'line items')}
        </div>
      </div>

      <div className="border border-slate-200 rounded-md overflow-hidden">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="text-white" style={{ backgroundColor: accent }}>
              <th className="px-3 py-2 text-left font-semibold w-10">{t('क्र.सं.', 'S.N.')}</th>
              {template.showSku && <th className="px-3 py-2 text-left font-semibold w-28">SKU</th>}
              <th className="px-3 py-2 text-left font-semibold">{t('विवरण / सामान', 'Particulars / Description')}</th>
              <th className="px-3 py-2 text-right font-semibold w-16">{t('परिमाण', 'Qty')}</th>
              <th className="px-3 py-2 text-right font-semibold w-28">{t('दर', 'Rate')}</th>
              <th className="px-3 py-2 text-right font-semibold w-32">{t('रकम', 'Amount')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {lines.map((line, i) => (
              <tr key={line.id}>
                <td className="px-3 py-2.5 font-mono text-slate-500">{i + 1}</td>
                {template.showSku && <td className="px-3 py-2.5 font-mono text-slate-600">{line.sku}</td>}
                <td className="px-3 py-2.5 font-medium text-slate-900">{line.productName}</td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums">{line.qty}</td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatMoney(line.unitPrice, currency)}</td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                  {formatMoney(line.qty * line.unitPrice, currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 px-3 py-2 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-700">
        <span className="font-semibold text-slate-900">{t('अक्षरमा:', 'In Words:')} </span>
        {amountInWordsNrs(grandTotal)}
      </div>

      <div className="mt-5 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
        <div className="text-xs text-slate-500 max-w-sm space-y-3">
          {showQr && (
            <div className="flex items-center gap-3 p-2.5 bg-slate-50 border border-slate-200 rounded-md">
              <QrPattern seed={template.qrPaymentId!} accent={accent} />
              <div className="text-[11px] leading-snug">
                <div className="font-semibold text-slate-900">{template.qrLabel || t('डिजिटल भुक्तानी', 'Digital Payment')}</div>
                <div className="font-mono text-slate-700 mt-0.5">{template.qrPaymentId}</div>
              </div>
            </div>
          )}
          <div className="space-y-1">
            {template.footerNote && <p className="font-medium text-slate-800">{template.footerNote}</p>}
            {template.showTerms && template.termsNote && <p className="leading-relaxed">{template.termsNote}</p>}
          </div>
        </div>

        <div className="w-full sm:w-64 space-y-1.5 text-xs font-mono tabular-nums">
          <div className="flex justify-between text-slate-600">
            <span className="font-sans">{t('उप-जम्मा', 'Subtotal')}</span>
            <span>{formatMoney(subtotal, currency)}</span>
          </div>
          {template.showDiscount && (
            <div className="flex justify-between text-slate-600">
              <span className="font-sans">{t('छुट', 'Discount')}</span>
              <span>−{formatMoney(discount, currency)}</span>
            </div>
          )}
          {template.showTax && (
            <div className="flex justify-between text-slate-600">
              <span className="font-sans">{t('भ्याट / कर', 'VAT / Tax')}</span>
              <span>{formatMoney(taxAmount, currency)}</span>
            </div>
          )}
          <div
            className="flex justify-between text-sm font-bold pt-2 border-t-2"
            style={{ borderColor: accent, color: accent }}
          >
            <span className="font-sans">{t('कुल जम्मा', 'Grand Total')}</span>
            <span>{formatMoney(grandTotal, currency)}</span>
          </div>
        </div>
      </div>

      {template.showSignature && (
        <div className="mt-12 pt-4 flex items-end justify-between text-xs text-slate-600">
          <div className="border-t border-slate-400 pt-1.5 w-40 text-center">{t('ग्राहकको हस्ताक्षर', 'Customer Signature')}</div>
          <div className="border-t border-slate-400 pt-1.5 w-44 text-center font-medium text-slate-800">
            {t('अधिकृत हस्ताक्षर', 'Authorized Signatory')}
          </div>
        </div>
      )}
    </div>
  );
}
