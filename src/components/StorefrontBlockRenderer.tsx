import { useMemo } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  MapPin,
  Package,
  Phone,
  Search,
  ShoppingBag,
  Trash2,
  Clock,
  Mail,
} from 'lucide-react';
import { formatMoney } from '../types/erp';
import {
  PublicCatalogItem,
  StorefrontBlock,
  StorefrontFontStyle,
  StorefrontThemePreset,
} from '../types/storefront';
import { useLanguage } from '../context/LanguageContext';

interface StorefrontBlockRendererProps {
  shopName: string;
  tagline: string;
  themePreset: StorefrontThemePreset;
  fontStyle: StorefrontFontStyle;
  accentColor: string;
  showOutOfStock: boolean;
  deliveryFee: number;
  freeDeliveryAbove: number;
  blocks: StorefrontBlock[];
  items: PublicCatalogItem[];
  selectedCategory?: string;
  onSelectCategory?: (category: string) => void;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  onProductClick?: (item: PublicCatalogItem) => void;
  onAddToBag?: (item: PublicCatalogItem) => void;
  onShopNowClick?: () => void;
  // Builder controls
  builderMode?: boolean;
  compactMobilePreview?: boolean;
  selectedBlockId?: string | null;
  onSelectBlock?: (blockId: string) => void;
  onMoveBlock?: (blockId: string, dir: -1 | 1) => void;
  onDuplicateBlock?: (blockId: string) => void;
  onToggleBlockVisible?: (blockId: string) => void;
  onDeleteBlock?: (blockId: string) => void;
}

export function StorefrontBlockRenderer({
  shopName,
  themePreset,
  fontStyle,
  accentColor,
  showOutOfStock,
  deliveryFee,
  freeDeliveryAbove,
  blocks,
  items,
  selectedCategory = 'All',
  onSelectCategory,
  searchQuery = '',
  onSearchChange,
  onProductClick,
  onAddToBag,
  onShopNowClick,
  builderMode = false,
  compactMobilePreview = false,
  selectedBlockId = null,
  onSelectBlock,
  onMoveBlock,
  onDuplicateBlock,
  onToggleBlockVisible,
  onDeleteBlock,
}: StorefrontBlockRendererProps) {
  const { t } = useLanguage();
  const isBoutique = themePreset === 'boutique';
  const isMarket = themePreset === 'market';

  const pageBg = isBoutique ? 'bg-[#faf9f6]' : 'bg-white';
  const surfaceBg = isBoutique ? 'bg-[#f3f1ec]' : 'bg-slate-50';
  const headingFontClass =
    fontStyle === 'editorial'
      ? 'font-serif tracking-tight'
      : 'font-sans tracking-tight';

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (!showOutOfStock && !it.inStock) return false;
      if (selectedCategory !== 'All' && it.category !== selectedCategory) return false;
      if (q) {
        const hay = `${it.name} ${it.category} ${it.sku} ${it.shortDescription}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, showOutOfStock, selectedCategory, searchQuery]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      if (showOutOfStock || it.inStock) {
        if (it.category) set.add(it.category);
      }
    });
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [items, showOutOfStock]);

  const renderBlockWrapper = (
    block: StorefrontBlock,
    index: number,
    content: React.ReactNode
  ) => {
    if (!builderMode) {
      if (!block.visible) return null;
      return <div key={block.id}>{content}</div>;
    }

    const isSelected = selectedBlockId === block.id;
    return (
      <div
        key={block.id}
        role="button"
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation();
          onSelectBlock?.(block.id);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectBlock?.(block.id);
          }
        }}
        className={`relative group text-left w-full transition-all cursor-pointer ${
          isSelected
            ? 'ring-2 ring-[#107c41] ring-inset z-10'
            : 'hover:ring-1 hover:ring-emerald-400/70 hover:ring-inset'
        } ${!block.visible ? 'opacity-45' : ''}`}
      >
        {isSelected && (
          <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-0.5 bg-white border border-slate-200 rounded-md shadow-sm px-1 py-0.5">
            <span className="text-[10px] font-semibold text-[#107c41] px-1.5 uppercase tracking-wide whitespace-nowrap">
              {block.type}
            </span>
            <button
              type="button"
              title="Move Up"
              disabled={index === 0}
              onClick={(e) => {
                e.stopPropagation();
                onMoveBlock?.(block.id, -1);
              }}
              className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              title="Move Down"
              disabled={index === blocks.length - 1}
              onClick={(e) => {
                e.stopPropagation();
                onMoveBlock?.(block.id, 1);
              }}
              className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              title="Duplicate"
              onClick={(e) => {
                e.stopPropagation();
                onDuplicateBlock?.(block.id);
              }}
              className="p-1 text-slate-500 hover:text-slate-900 rounded"
            >
              <Copy className="w-3 h-3" />
            </button>
            <button
              type="button"
              title={block.visible ? 'Hide section' : 'Show section'}
              onClick={(e) => {
                e.stopPropagation();
                onToggleBlockVisible?.(block.id);
              }}
              className="p-1 text-slate-500 hover:text-slate-900 rounded"
            >
              {block.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            </button>
            <button
              type="button"
              title="Delete section"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteBlock?.(block.id);
              }}
              className="p-1 text-slate-500 hover:text-rose-600 rounded"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        )}
        {!block.visible && (
          <div className="absolute top-2 right-2 z-20 bg-slate-900 text-white text-[10px] font-medium px-2 py-0.5 rounded">
            Hidden
          </div>
        )}
        {content}
      </div>
    );
  };

  return (
    <div className={`w-full ${pageBg} text-slate-900`}>
      {blocks.map((block, index) => {
        if (block.type === 'announcement') {
          const msg =
            block.content.message?.trim() ||
            (freeDeliveryAbove > 0
              ? `Free delivery on orders above ${formatMoney(freeDeliveryAbove, 'NPR')}`
              : 'Welcome to our online store');
          return renderBlockWrapper(
            block,
            index,
            <div
              className="w-full px-4 py-2 text-center text-xs font-medium text-white"
              style={{ backgroundColor: accentColor }}
            >
              {msg}
            </div>
          );
        }

        if (block.type === 'hero') {
          const isCentered = block.content.heroLayout === 'centered';
          const headline = block.content.headline || `Everyday goods from ${shopName}`;
          const subtitle =
            block.content.subtitle ||
            'Browse live inventory, add items to your bag, and order online in minutes.';
          const ctaLabel = block.content.ctaLabel || 'Shop Now';
          const hasImg = Boolean(block.content.imageDataUrl);

          if (isCentered) {
            return renderBlockWrapper(
              block,
              index,
              <section className={`relative w-full ${surfaceBg} border-b border-slate-200/70`}>
                <div
                  className={`max-w-5xl mx-auto px-5 ${
                    compactMobilePreview ? 'py-10' : 'py-14 sm:py-20'
                  } text-center space-y-5`}
                >
                  <h1
                    className={`${headingFontClass} font-bold text-slate-900 leading-[1.1] mx-auto max-w-2xl ${
                      compactMobilePreview
                        ? 'text-2xl'
                        : 'text-3xl sm:text-5xl'
                    }`}
                    style={{ textWrap: 'balance' }}
                  >
                    {headline}
                  </h1>
                  <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto leading-relaxed">
                    {subtitle}
                  </p>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        if (builderMode) return;
                        e.stopPropagation();
                        onShopNowClick?.();
                      }}
                      className="inline-flex items-center justify-center px-6 py-2.5 text-sm font-semibold text-white rounded-md transition-opacity hover:opacity-90 whitespace-nowrap"
                      style={{ backgroundColor: accentColor }}
                    >
                      {ctaLabel}
                    </button>
                  </div>
                  {hasImg && (
                    <div className="pt-4 max-w-3xl mx-auto">
                      <img
                        src={block.content.imageDataUrl}
                        alt={headline}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-80 object-cover rounded-lg border border-slate-200/80"
                      />
                    </div>
                  )}
                </div>
              </section>
            );
          }

          return renderBlockWrapper(
            block,
            index,
            <section className={`w-full ${surfaceBg} border-b border-slate-200/70`}>
              <div
                className={`max-w-6xl mx-auto grid ${
                  compactMobilePreview
                    ? 'grid-cols-1'
                    : 'grid-cols-1 md:grid-cols-12'
                } items-stretch`}
              >
                <div
                  className={`${
                    compactMobilePreview ? 'p-6' : 'p-6 sm:p-10 lg:p-14 md:col-span-6'
                  } flex flex-col justify-center space-y-4`}
                >
                  <h1
                    className={`${headingFontClass} font-bold text-slate-900 leading-[1.12] ${
                      compactMobilePreview
                        ? 'text-2xl'
                        : 'text-3xl sm:text-4xl lg:text-[42px]'
                    }`}
                    style={{ textWrap: 'balance' }}
                  >
                    {headline}
                  </h1>
                  <p className="text-sm sm:text-[15px] text-slate-600 max-w-md leading-relaxed">
                    {subtitle}
                  </p>
                  <div className="pt-2 flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={(e) => {
                        if (builderMode) return;
                        e.stopPropagation();
                        onShopNowClick?.();
                      }}
                      className="inline-flex items-center justify-center px-6 py-2.5 text-sm font-semibold text-white rounded-md transition-opacity hover:opacity-90 whitespace-nowrap"
                      style={{ backgroundColor: accentColor }}
                    >
                      {ctaLabel}
                    </button>
                    {deliveryFee === 0 ? (
                      <span className="text-xs text-slate-500">Free delivery available</span>
                    ) : freeDeliveryAbove > 0 ? (
                      <span className="text-xs text-slate-500 tabular-nums">
                        Free delivery above {formatMoney(freeDeliveryAbove, 'NPR')}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div
                  className={`${
                    compactMobilePreview ? 'h-52' : 'min-h-[240px] md:min-h-[340px] md:col-span-6'
                  } relative overflow-hidden bg-slate-200/60`}
                >
                  {hasImg ? (
                    <img
                      src={block.content.imageDataUrl}
                      alt={headline}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div
                      className="w-full h-full flex flex-col items-center justify-center p-6 text-center"
                      style={{
                        background: `linear-gradient(135deg, ${accentColor}16 0%, #f1f5f9 55%, ${accentColor}10 100%)`,
                      }}
                    >
                      <div
                        className="w-14 h-14 rounded-lg flex items-center justify-center mb-3 bg-white border border-slate-200/80"
                        style={{ color: accentColor }}
                      >
                        <ShoppingBag className="w-7 h-7" />
                      </div>
                      <p className={`${headingFontClass} text-base font-semibold text-slate-800`}>
                        {shopName}
                      </p>
                      <p className="text-xs text-slate-500 mt-1 tabular-nums">
                        {items.filter((i) => showOutOfStock || i.inStock).length} products available online
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </section>
          );
        }

        if (block.type === 'categories') {
          return renderBlockWrapper(
            block,
            index,
            <section className="max-w-6xl mx-auto px-5 py-6 border-b border-slate-200/60">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {block.content.title && (
                  <h2 className={`${headingFontClass} text-sm font-semibold text-slate-900`}>
                    {block.content.title}
                  </h2>
                )}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full">
                  {categories.map((cat) => {
                    const active = selectedCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={(e) => {
                          if (builderMode) return;
                          e.stopPropagation();
                          onSelectCategory?.(cat);
                        }}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 border ${
                          active
                            ? 'text-white border-transparent'
                            : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900 hover:border-slate-300'
                        }`}
                        style={active ? { backgroundColor: accentColor } : undefined}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          );
        }

        if (block.type === 'products') {
          const baseList = block.content.showFeaturedOnly
            ? visibleItems.filter((it) => it.featured)
            : visibleItems;
          const displayItems =
            block.content.showFeaturedOnly && baseList.length === 0
              ? visibleItems.slice(0, 6)
              : baseList;
          const cols = compactMobilePreview
            ? 'grid-cols-2'
            : block.content.columns === 4 || isMarket
              ? 'grid-cols-2 md:grid-cols-4'
              : block.content.columns === 2
                ? 'grid-cols-1 sm:grid-cols-2'
                : 'grid-cols-2 md:grid-cols-3';

          return renderBlockWrapper(
            block,
            index,
            <section
              id={`store-products-${block.id}`}
              className={`max-w-6xl mx-auto px-5 ${compactMobilePreview ? 'py-7' : 'py-10 sm:py-12'}`}
            >
              <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
                <div>
                  <h2
                    className={`${headingFontClass} font-bold text-slate-900 ${
                      compactMobilePreview ? 'text-lg' : 'text-xl sm:text-2xl'
                    }`}
                  >
                    {block.content.title || 'Featured Products'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {displayItems.length} item{displayItems.length === 1 ? '' : 's'}
                    {selectedCategory !== 'All' ? ` · ${selectedCategory}` : ''}
                  </p>
                </div>
                {block.content.showSearch !== false && (
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      readOnly={builderMode}
                      onClick={(e) => {
                        if (!builderMode) e.stopPropagation();
                      }}
                      onChange={(e) => onSearchChange?.(e.target.value)}
                      placeholder={t('सामान खोज्नुहोस्...', 'Search products...')}
                      className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:border-slate-400 outline-none"
                    />
                  </div>
                )}
              </div>

              {displayItems.length === 0 ? (
                <div className={`border border-dashed border-slate-300 rounded-lg p-10 text-center ${surfaceBg}`}>
                  <Package className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-700">
                    {t('कुनै सामान फेला परेन', 'No products to show')}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {searchQuery || selectedCategory !== 'All'
                      ? t(
                          'खोजी सफा गर्नुहोस् वा अर्को श्रेणी छान्नुहोस्।',
                          'Try clearing your search or choosing another category.'
                        )
                      : t(
                          'स्टकमा सामान थप्नुहोस् वा क्याटलगबाट देखाउनुहोस्।',
                          'Add products in Inventory or unhide items from the Catalog button.'
                        )}
                  </p>
                </div>
              ) : (
                <div className={`grid ${cols} gap-4 sm:gap-6`}>
                  {displayItems.map((item) => (
                    <article
                      key={item.id}
                      onClick={(e) => {
                        if (builderMode) return;
                        e.stopPropagation();
                        onProductClick?.(item);
                      }}
                      className={`group flex flex-col border border-slate-200/80 rounded-lg overflow-hidden bg-white transition-transform duration-150 ${
                        builderMode ? '' : 'cursor-pointer hover:-translate-y-0.5 hover:shadow-sm'
                      }`}
                    >
                      <div className={`aspect-[4/3] w-full ${surfaceBg} overflow-hidden relative`}>
                        {item.imageDataUrl ? (
                          <img
                            src={item.imageDataUrl}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 p-3">
                            <Package className="w-7 h-7 opacity-60" />
                            <span className="text-[11px] text-slate-400 mt-1 truncate max-w-full">
                              {item.category}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-[11px] text-slate-500 truncate">
                            {item.category || 'General'}
                            <span aria-hidden="true"> · </span>
                            {item.unit}
                          </p>
                          <h3 className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
                            {item.name}
                          </h3>
                          <div className="flex items-baseline gap-2 pt-0.5">
                            <span className="text-[15px] font-semibold text-slate-900 font-mono tabular-nums">
                              {formatMoney(item.price, 'NPR')}
                            </span>
                            {item.compareAtPrice > item.price && (
                              <span className="text-xs text-slate-400 line-through font-mono tabular-nums">
                                {formatMoney(item.compareAtPrice, 'NPR')}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                          <span
                            className={`text-[11px] font-medium whitespace-nowrap ${
                              item.inStock ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {item.inStock ? t('उपलब्ध', 'In Stock') : t('सकियो', 'Out of Stock')}
                          </span>
                          <button
                            type="button"
                            disabled={!item.inStock}
                            onClick={(e) => {
                              if (builderMode) return;
                              e.stopPropagation();
                              onAddToBag?.(item);
                            }}
                            className="px-2.5 py-1.5 text-[11px] font-semibold rounded border border-slate-200 text-slate-800 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                          >
                            {t('झोलामा', 'Add to Bag')}
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          );
        }

        if (block.type === 'story') {
          return renderBlockWrapper(
            block,
            index,
            <section className={`w-full ${surfaceBg} border-y border-slate-200/70`}>
              <div className="max-w-3xl mx-auto px-5 py-10 sm:py-14 text-center space-y-3">
                <h2 className={`${headingFontClass} text-xl sm:text-2xl font-bold text-slate-900`}>
                  {block.content.title || 'About Our Shop'}
                </h2>
                <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                  {block.content.body ||
                    'We carefully pack and verify every order directly from our retail store before delivery.'}
                </p>
              </div>
            </section>
          );
        }

        if (block.type === 'trust') {
          const trustItems =
            block.content.items && block.content.items.length > 0
              ? block.content.items
              : ['Same-Day Dispatch', 'eSewa & Khalti', 'Fonepay QR', 'Cash on Delivery'];
          return renderBlockWrapper(
            block,
            index,
            <section className="w-full border-y border-slate-200/80 bg-white">
              <div className="max-w-6xl mx-auto px-5 py-5 flex flex-wrap items-center justify-center sm:justify-between gap-x-6 gap-y-2 text-xs font-medium text-slate-600">
                {trustItems.map((label, i) => (
                  <span key={`${label}-${i}`} className="whitespace-nowrap">
                    {label}
                  </span>
                ))}
              </div>
            </section>
          );
        }

        if (block.type === 'contact') {
          return renderBlockWrapper(
            block,
            index,
            <footer className={`w-full ${surfaceBg} border-t border-slate-200/80`}>
              <div className="max-w-6xl mx-auto px-5 py-9 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-xs">
                <div className="space-y-1.5">
                  <p className={`${headingFontClass} text-base font-bold text-slate-900`}>
                    {shopName}
                  </p>
                  <p className="text-slate-600 leading-relaxed">
                    {block.content.title || 'Visit or Contact Us'}
                  </p>
                </div>
                {block.content.address && (
                  <div className="flex items-start gap-2 text-slate-600">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>{block.content.address}</span>
                  </div>
                )}
                {block.content.hours && (
                  <div className="flex items-start gap-2 text-slate-600">
                    <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>{block.content.hours}</span>
                  </div>
                )}
                <div className="space-y-1.5 text-slate-600">
                  {block.content.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-mono tabular-nums">{block.content.phone}</span>
                    </div>
                  )}
                  {block.content.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{block.content.email}</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="max-w-6xl mx-auto px-5 py-3 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>© {new Date().getFullYear()} {shopName}</span>
                <span>{t('अनलाइन क्याटलग', 'Online Catalog')}</span>
              </div>
            </footer>
          );
        }

        return null;
      })}
    </div>
  );
}
