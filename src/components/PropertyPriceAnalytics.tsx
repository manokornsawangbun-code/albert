import { useMemo, useState } from 'react';
import { max, mean, median, min, scaleBand, scaleLinear, sum } from 'd3';
import { BarChart3, ChevronDown, ChevronUp } from 'lucide-react';
import {
  formatTHB,
  PROPERTY_TYPE_LABELS,
  type PropertyListing,
  type PropertyType,
} from '../types/property';

type AnalyticsMetric = 'avgPrice' | 'pricePerSqm' | 'portfolioValue';

interface PropertyPriceAnalyticsProps {
  properties: PropertyListing[];
  loading: boolean;
  selectedType: PropertyType | 'all';
  onSelectType: (type: PropertyType | 'all') => void;
}

interface TypePriceSummary {
  type: PropertyType;
  label: string;
  count: number;
  availableCount: number;
  avgPrice: number;
  medianPrice: number;
  minPrice: number;
  maxPrice: number;
  avgPricePerSqm: number;
  totalValue: number;
  valueSharePercent: number;
}

const PROPERTY_TYPE_ORDER: PropertyType[] = ['house', 'condo', 'townhome', 'villa', 'land'];

const METRIC_OPTIONS: { id: AnalyticsMetric; label: string }[] = [
  { id: 'avgPrice', label: 'ราคาเฉลี่ย' },
  { id: 'pricePerSqm', label: 'ราคา / ตร.ม.' },
  { id: 'portfolioValue', label: 'มูลค่ารวม' },
];

function formatMillionsTHB(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0 ลบ.';
  const millions = value / 1_000_000;
  if (millions >= 100) return `${millions.toFixed(0)} ลบ.`;
  if (millions >= 10) return `${millions.toFixed(1)} ลบ.`;
  return `${millions.toFixed(2)} ลบ.`;
}

export function PropertyPriceAnalytics({
  properties,
  loading,
  selectedType,
  onSelectType,
}: PropertyPriceAnalyticsProps) {
  const [isOpen, setIsOpen] = useState(true);
  const [metric, setMetric] = useState<AnalyticsMetric>('avgPrice');
  const [hoveredType, setHoveredType] = useState<PropertyType | null>(null);

  const summaries = useMemo<TypePriceSummary[]>(() => {
    const grandTotal = sum(properties, (p) => p.price) || 0;

    return PROPERTY_TYPE_ORDER.map((type) => {
      const items = properties.filter((p) => p.propertyType === type);
      const prices = items.map((p) => p.price).filter((n) => Number.isFinite(n) && n > 0);
      const perSqmList = items
        .filter((p) => p.areaSqm > 0 && p.price > 0)
        .map((p) => p.price / p.areaSqm);
      const totalValue = sum(prices) || 0;

      return {
        type,
        label: PROPERTY_TYPE_LABELS[type],
        count: items.length,
        availableCount: items.filter((p) => p.status === 'available').length,
        avgPrice: mean(prices) ?? 0,
        medianPrice: median(prices) ?? 0,
        minPrice: min(prices) ?? 0,
        maxPrice: max(prices) ?? 0,
        avgPricePerSqm: mean(perSqmList) ?? 0,
        totalValue,
        valueSharePercent: grandTotal > 0 ? (totalValue / grandTotal) * 100 : 0,
      };
    });
  }, [properties]);

  const activeFocusType: PropertyType | null =
    hoveredType ?? (selectedType !== 'all' ? selectedType : null);

  const focusedSummary = useMemo(() => {
    if (activeFocusType) {
      return summaries.find((s) => s.type === activeFocusType) || null;
    }
    const populated = summaries.filter((s) => s.count > 0);
    if (populated.length === 0) return null;
    return populated.reduce((best, cur) => (cur.avgPrice > best.avgPrice ? cur : best), populated[0]);
  }, [activeFocusType, summaries]);

  const overallAvgPrice = useMemo(() => {
    const prices = properties.map((p) => p.price).filter((n) => Number.isFinite(n) && n > 0);
    return mean(prices) ?? 0;
  }, [properties]);

  const chartGeometry = useMemo(() => {
    const width = 720;
    const height = 172;
    const margin = { top: 18, right: 14, bottom: 26, left: 58 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const xScale = scaleBand<PropertyType>()
      .domain(summaries.map((s) => s.type))
      .range([0, innerWidth])
      .padding(0.44);

    const maxDomainRaw =
      metric === 'avgPrice'
        ? max(summaries, (s) => Math.max(s.maxPrice, s.avgPrice)) ?? 0
        : metric === 'pricePerSqm'
        ? max(summaries, (s) => s.avgPricePerSqm) ?? 0
        : max(summaries, (s) => s.totalValue) ?? 0;

    const yMax = maxDomainRaw > 0 ? maxDomainRaw * 1.16 : 1;

    const yScale = scaleLinear().domain([0, yMax]).nice(3).range([innerHeight, 0]);
    const yTicks = yScale.ticks(3);

    return {
      width,
      height,
      margin,
      innerWidth,
      innerHeight,
      xScale,
      yScale,
      yTicks,
    };
  }, [summaries, metric]);

  function handleTypeToggle(type: PropertyType) {
    onSelectType(selectedType === type ? 'all' : type);
  }

  return (
    <section
      aria-label="สรุปสถิติราคาอสังหาริมทรัพย์แยกตามประเภท"
      className="max-w-[1200px] mx-auto px-6 pt-2 pb-6"
    >
      <div className="ios-glass-panel rounded-2xl p-4 sm:p-5 space-y-3.5">
        {/* Compact Header & iOS Segmented Control + Open/Close Toggle Icon */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900">
                <BarChart3 className="w-4 h-4 text-[#8C6D46]" />
                <h2>สรุปสถิติราคาแต่ละประเภท</h2>
              </div>
              {overallAvgPrice > 0 && (
                <span className="text-xs text-zinc-500 tabular-nums">
                  · เฉลี่ยทั้งพอร์ต {formatTHB(Math.round(overallAvgPrice))}
                </span>
              )}
            </div>

            <button
              type="button"
              aria-expanded={isOpen}
              aria-label={isOpen ? 'ซ่อนสรุปสถิติราคา' : 'แสดงสรุปสถิติราคา'}
              onClick={() => setIsOpen((prev) => !prev)}
              className="md:hidden inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white/75 border border-white/80 text-zinc-700 hover:text-zinc-900 hover:bg-white transition-colors shrink-0 cursor-pointer"
            >
              {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex items-center gap-2 self-start md:self-auto">
            {isOpen && (
              <div
                role="tablist"
                aria-label="เลือกมุมมองสถิติราคา"
                className="ios-segmented-track inline-flex items-center gap-1 p-0.5 rounded-xl overflow-x-auto max-w-full"
              >
                {METRIC_OPTIONS.map((option) => {
                  const active = metric === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setMetric(option.id)}
                      className={`px-3 py-1.5 text-[11px] font-medium rounded-[10px] whitespace-nowrap shrink-0 transition-all duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332] ${
                        active
                          ? 'bg-white/95 text-zinc-900 shadow-[0_2px_8px_rgba(24,24,27,0.08)]'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              aria-expanded={isOpen}
              aria-label={isOpen ? 'ซ่อนสรุปสถิติราคา' : 'แสดงสรุปสถิติราคา'}
              onClick={() => setIsOpen((prev) => !prev)}
              className="hidden md:inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white/75 border border-white/80 text-zinc-700 hover:text-zinc-900 hover:bg-white transition-colors shrink-0 cursor-pointer"
            >
              {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {isOpen && (loading ? (
          <div className="space-y-3 pt-1 animate-pulse">
            <div className="h-[164px] w-full rounded-xl bg-white/45 border border-white/60" />
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-3 border-t border-zinc-900/[0.07]">
              {[1, 2, 3, 4, 5].map((n) => (
                <div key={n} className="space-y-1.5">
                  <div className="h-3 w-14 bg-zinc-200/70 rounded" />
                  <div className="h-4 w-20 bg-zinc-200/70 rounded" />
                </div>
              ))}
            </div>
          </div>
        ) : properties.length === 0 ? (
          <div className="py-6 text-center space-y-1 border-t border-zinc-900/[0.06]">
            <p className="text-xs font-medium text-zinc-800">
              ยังไม่มีข้อมูลประกาศสำหรับคำนวณสถิติราคา
            </p>
          </div>
        ) : (
          <>
            {/* Compact Interactive Focus Strip */}
            {focusedSummary && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white/55 border border-white/75 backdrop-blur-md text-xs">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-semibold text-zinc-900">{focusedSummary.label}</span>
                  <span className="text-[11px] text-zinc-500 tabular-nums">
                    {focusedSummary.count} โครงการ · พร้อมขาย {focusedSummary.availableCount}
                  </span>
                  {selectedType === focusedSummary.type && (
                    <button
                      type="button"
                      onClick={() => onSelectType('all')}
                      className="text-[11px] font-medium text-[#1B4332] hover:underline cursor-pointer"
                    >
                      ล้างตัวกรอง
                    </button>
                  )}
                </div>

                {focusedSummary.count > 0 ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[11px]">
                    <span>
                      <span className="text-zinc-500">เฉลี่ย </span>
                      <span className="font-semibold text-zinc-900 tabular-nums">
                        {formatTHB(Math.round(focusedSummary.avgPrice))}
                      </span>
                    </span>
                    <span>
                      <span className="text-zinc-500">ช่วง </span>
                      <span className="font-medium text-zinc-800 tabular-nums">
                        {formatMillionsTHB(focusedSummary.minPrice)}–{formatMillionsTHB(focusedSummary.maxPrice)}
                      </span>
                    </span>
                    <span>
                      <span className="text-zinc-500">ต่อ ตร.ม. </span>
                      <span className="font-semibold text-[#1B4332] tabular-nums">
                        {focusedSummary.avgPricePerSqm > 0
                          ? formatTHB(Math.round(focusedSummary.avgPricePerSqm))
                          : '—'}
                      </span>
                    </span>
                  </div>
                ) : (
                  <span className="text-[11px] text-zinc-500">ยังไม่มีรายการ</span>
                )}
              </div>
            )}

            {/* Compact D3 SVG Chart Canvas */}
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
                className="w-full min-w-[480px] h-auto select-none"
                role="img"
                aria-label="กราฟแท่ง D3 แสดงสถิติราคาอสังหาริมทรัพย์แต่ละประเภท"
              >
                <defs>
                  <linearGradient id="iosEmeraldBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1B4332" stopOpacity="0.92" />
                    <stop offset="100%" stopColor="#2D6A4F" stopOpacity="0.68" />
                  </linearGradient>
                  <linearGradient id="iosGoldBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8C6D46" stopOpacity="0.92" />
                    <stop offset="100%" stopColor="#B08E62" stopOpacity="0.68" />
                  </linearGradient>
                  <linearGradient id="iosMutedBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1B4332" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="#2D6A4F" stopOpacity="0.18" />
                  </linearGradient>
                </defs>

                <g transform={`translate(${chartGeometry.margin.left},${chartGeometry.margin.top})`}>
                  {chartGeometry.yTicks.map((tickValue) => {
                    const y = chartGeometry.yScale(tickValue);
                    const tickLabel =
                      metric === 'pricePerSqm'
                        ? tickValue === 0
                          ? '0'
                          : `${Math.round(tickValue / 1000).toLocaleString('th-TH')}k`
                        : formatMillionsTHB(tickValue);
                    return (
                      <g key={tickValue} transform={`translate(0,${y})`}>
                        <line
                          x1={0}
                          x2={chartGeometry.innerWidth}
                          y1={0}
                          y2={0}
                          stroke="rgba(24, 24, 27, 0.08)"
                          strokeDasharray={tickValue === 0 ? undefined : '4 4'}
                        />
                        <text
                          x={-10}
                          y={3.5}
                          textAnchor="end"
                          className="fill-zinc-500 text-[10px] tabular-nums"
                        >
                          {tickLabel}
                        </text>
                      </g>
                    );
                  })}

                  {summaries.map((item) => {
                    const x = chartGeometry.xScale(item.type) ?? 0;
                    const bandwidth = chartGeometry.xScale.bandwidth();
                    const centerX = x + bandwidth / 2;

                    const primaryValue =
                      metric === 'avgPrice'
                        ? item.avgPrice
                        : metric === 'pricePerSqm'
                        ? item.avgPricePerSqm
                        : item.totalValue;

                    const barTop = chartGeometry.yScale(primaryValue);
                    const barHeight = Math.max(0, chartGeometry.innerHeight - barTop);

                    const isSelected = selectedType === item.type;
                    const isHovered = hoveredType === item.type;
                    const isDimmed =
                      activeFocusType !== null && activeFocusType !== item.type;

                    const fillId = isSelected || isHovered
                      ? 'url(#iosGoldBar)'
                      : isDimmed
                      ? 'url(#iosMutedBar)'
                      : 'url(#iosEmeraldBar)';

                    const valueLabel =
                      item.count === 0
                        ? '—'
                        : metric === 'pricePerSqm'
                        ? `${Math.round(primaryValue / 1000).toLocaleString('th-TH')}k`
                        : formatMillionsTHB(primaryValue);

                    const minY = chartGeometry.yScale(item.minPrice);
                    const maxY = chartGeometry.yScale(item.maxPrice);
                    const showRange =
                      metric === 'avgPrice' && item.count > 1 && item.maxPrice > item.minPrice;

                    return (
                      <g
                        key={item.type}
                        role="button"
                        tabIndex={0}
                        aria-label={`${item.label}: ${valueLabel}`}
                        onMouseEnter={() => setHoveredType(item.type)}
                        onMouseLeave={() => setHoveredType(null)}
                        onFocus={() => setHoveredType(item.type)}
                        onBlur={() => setHoveredType(null)}
                        onClick={() => handleTypeToggle(item.type)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleTypeToggle(item.type);
                          }
                        }}
                        className="cursor-pointer focus:outline-none"
                      >
                        <rect
                          x={x - 8}
                          y={0}
                          width={bandwidth + 16}
                          height={chartGeometry.innerHeight + 24}
                          fill="transparent"
                        />

                        {(isHovered || isSelected) && (
                          <rect
                            x={x - 5}
                            y={-4}
                            width={bandwidth + 10}
                            height={chartGeometry.innerHeight + 8}
                            rx={10}
                            fill="rgba(255, 255, 255, 0.45)"
                            stroke="rgba(140, 109, 70, 0.3)"
                          />
                        )}

                        {item.count > 0 && barHeight > 0 && (
                          <rect
                            x={x}
                            y={barTop}
                            width={bandwidth}
                            height={barHeight}
                            rx={7}
                            fill={fillId}
                            className="transition-opacity duration-200"
                          />
                        )}

                        {showRange && (
                          <g>
                            <line
                              x1={centerX}
                              x2={centerX}
                              y1={maxY}
                              y2={minY}
                              stroke="rgba(24, 24, 27, 0.52)"
                              strokeWidth={1.25}
                            />
                            <line
                              x1={centerX - 6}
                              x2={centerX + 6}
                              y1={maxY}
                              y2={maxY}
                              stroke="rgba(24, 24, 27, 0.65)"
                              strokeWidth={1.5}
                              strokeLinecap="round"
                            />
                            <line
                              x1={centerX - 6}
                              x2={centerX + 6}
                              y1={minY}
                              y2={minY}
                              stroke="rgba(24, 24, 27, 0.65)"
                              strokeWidth={1.5}
                              strokeLinecap="round"
                            />
                            <circle
                              cx={centerX}
                              cy={barTop}
                              r={2.8}
                              fill="#FFFFFF"
                              stroke="#18181B"
                              strokeWidth={1.25}
                            />
                          </g>
                        )}

                        <text
                          x={centerX}
                          y={Math.max(10, (showRange ? maxY : barTop) - 6)}
                          textAnchor="middle"
                          className={`text-[10px] font-semibold tabular-nums ${
                            isSelected || isHovered ? 'fill-zinc-900' : 'fill-zinc-700'
                          }`}
                        >
                          {valueLabel}
                        </text>

                        <text
                          x={centerX}
                          y={chartGeometry.innerHeight + 16}
                          textAnchor="middle"
                          className={`text-[11px] ${
                            isSelected || isHovered
                              ? 'fill-zinc-900 font-semibold'
                              : 'fill-zinc-700 font-medium'
                          }`}
                        >
                          {item.label}
                        </text>
                      </g>
                    );
                  })}
                </g>
              </svg>
            </div>

            {/* Compact Summary Row */}
            <div className="border-t border-zinc-900/[0.08] pt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {summaries.map((item) => {
                const isSelected = selectedType === item.type;
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => handleTypeToggle(item.type)}
                    onMouseEnter={() => setHoveredType(item.type)}
                    onMouseLeave={() => setHoveredType(null)}
                    className={`text-left px-3 py-2 rounded-xl transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4332] ${
                      isSelected
                        ? 'bg-white/85 shadow-[0_4px_12px_-6px_rgba(24,24,27,0.18)] ring-1 ring-[#1B4332]/30'
                        : 'hover:bg-white/55'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-1.5">
                      <span className="text-[11px] font-semibold text-zinc-900 truncate">
                        {item.label}
                      </span>
                      <span className="text-[10px] text-zinc-500 tabular-nums shrink-0">
                        {item.count}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-900">
                      {item.count > 0 ? formatMillionsTHB(item.avgPrice) : '—'}
                    </p>
                    <p className="text-[10px] text-zinc-500 tabular-nums truncate">
                      {item.count > 0
                        ? metric === 'portfolioValue'
                          ? `${item.valueSharePercent.toFixed(0)}% · รวม ${formatMillionsTHB(item.totalValue)}`
                          : item.avgPricePerSqm > 0
                          ? `${formatTHB(Math.round(item.avgPricePerSqm))}/ตร.ม.`
                          : `${formatMillionsTHB(item.minPrice)}–${formatMillionsTHB(item.maxPrice)}`
                        : 'ไม่มีรายการ'}
                    </p>
                  </button>
                );
              })}
            </div>
          </>
        ))}
      </div>
    </section>
  );
}
