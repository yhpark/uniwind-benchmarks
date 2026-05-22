import './unistyles'
import './uniwind.css'

import { useBenchmark } from '@uniwind-benchmarks/benchmark'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { StyleSheet as UStyleSheet } from 'react-native-unistyles'

type Variant =
  | 'stylesheet'
  | 'stylesheet-array'
  | 'object-array'
  | 'long-array'
  | 'unistyles'
  | 'uniwind'

const VARIANTS: { id: Variant; label: string }[] = [
  { id: 'stylesheet', label: 'StyleSheet (baseline)' },
  { id: 'stylesheet-array', label: 'SS.create primitives in array (4 elements)' },
  { id: 'object-array', label: 'Plain objects in array (4 elements)' },
  { id: 'long-array', label: 'Long array (9 elements)' },
  { id: 'unistyles', label: 'Unistyles 3' },
  { id: 'uniwind', label: 'Uniwind' },
]

const REPS_PER_VARIANT = 20
const COOLDOWN_MS = 2000
const LONG_COOLDOWN_MS = 60_000
const LONG_COOLDOWN_EVERY = 5

type Mode = 'idle' | 'manual' | 'auto' | 'done'
type Session = { variant: Variant; measurements: number[] }

function buildSchedule(reps: number): Variant[] {
  // Balanced round-robin: each round contains every variant exactly once,
  // shuffled internally. Drift hits all variants equally per round.
  const items: Variant[] = []
  for (let r = 0; r < reps; r++) {
    const round = VARIANTS.map((v) => v.id)
    for (let i = round.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      const tmp = round[i]
      round[i] = round[j]
      round[j] = tmp
    }
    items.push(...round)
  }
  return items
}

function pct(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  const rank = (p / 100) * (sorted.length - 1)
  const lo = Math.floor(rank)
  const hi = Math.ceil(rank)
  if (lo === hi) return sorted[lo]
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (rank - lo)
}

function describe(values: number[]) {
  const n = values.length
  if (n === 0) {
    return { n: 0, mean: 0, median: 0, trimmedMean: 0, p95: 0, stddev: 0, min: 0, max: 0 }
  }
  const sorted = [...values].sort((a, b) => a - b)
  const mean = sorted.reduce((s, v) => s + v, 0) / n
  const median = pct(sorted, 50)
  const trimCount = Math.floor(n * 0.05)
  const trimmed = sorted.slice(trimCount, n - trimCount)
  const trimmedMean =
    trimmed.length === 0 ? mean : trimmed.reduce((s, v) => s + v, 0) / trimmed.length
  const p95 = pct(sorted, 95)
  const variance = sorted.reduce((s, v) => s + (v - mean) ** 2, 0) / n
  const stddev = Math.sqrt(variance)
  return {
    n,
    mean,
    median,
    trimmedMean,
    p95,
    stddev,
    min: sorted[0],
    max: sorted[n - 1],
  }
}

function App() {
  const [mode, setMode] = useState<Mode>('idle')
  const [manualVariant, setManualVariant] = useState<Variant>('stylesheet')
  const [schedule, setSchedule] = useState<Variant[]>([])
  const [index, setIndex] = useState(0)
  const [sessions, setSessions] = useState<Session[]>([])

  const startAuto = () => {
    const next = buildSchedule(REPS_PER_VARIANT)
    console.log(`[BENCH] schedule: ${JSON.stringify(next)}`)
    setSchedule(next)
    setIndex(0)
    setSessions([])
    setMode('auto')
  }

  const handleComplete = (measurements: number[]) => {
    if (mode === 'auto') {
      const variant = schedule[index]
      console.log(
        `[BENCH] ${index + 1}/${schedule.length} ${JSON.stringify({ variant, measurements })}`
      )
      setSessions((s) => [...s, { variant, measurements }])
      if (index + 1 < schedule.length) {
        const isLong = (index + 1) % LONG_COOLDOWN_EVERY === 0
        const wait = isLong ? LONG_COOLDOWN_MS : COOLDOWN_MS
        if (isLong) console.log(`[BENCH] long cooldown ${wait}ms after session ${index + 1}`)
        setTimeout(() => setIndex((i) => i + 1), wait)
      } else {
        setMode('done')
        console.log('[BENCH] schedule complete')
      }
    } else if (mode === 'manual') {
      console.log(`[BENCH] manual ${JSON.stringify({ variant: manualVariant, measurements })}`)
    }
  }

  return (
    <View style={shell.container}>
      <Text style={shell.header}>Array styling benchmark</Text>

      {mode === 'idle' && (
        <View style={shell.controls}>
          <Pressable style={shell.cta} onPress={startAuto}>
            <Text style={shell.ctaText}>
              Run auto · {VARIANTS.length} variants × {REPS_PER_VARIANT} reps · randomized
            </Text>
          </Pressable>
          <Text style={shell.subtle}>Or pick a single variant to run manually:</Text>
          <VariantPicker
            value={manualVariant}
            onChange={(v) => {
              setManualVariant(v)
              setMode('manual')
            }}
          />
        </View>
      )}

      {mode === 'manual' && (
        <>
          <View style={shell.controls}>
            <Pressable style={shell.cta} onPress={() => setMode('idle')}>
              <Text style={shell.ctaText}>← back</Text>
            </Pressable>
            <VariantPicker value={manualVariant} onChange={setManualVariant} />
          </View>
          <BenchmarkRun
            key={`manual-${manualVariant}`}
            variant={manualVariant}
            onComplete={handleComplete}
          />
        </>
      )}

      {mode === 'auto' && (
        <>
          <View style={shell.statsContainer}>
            <Text style={shell.statsText}>
              Running auto · {index + 1} / {schedule.length}
            </Text>
            <Text style={shell.statsText}>variant: {schedule[index]}</Text>
          </View>
          <BenchmarkRun
            key={`auto-${index}`}
            variant={schedule[index]}
            onComplete={handleComplete}
          />
        </>
      )}

      {mode === 'done' && <Summary sessions={sessions} onReset={() => setMode('idle')} />}
    </View>
  )
}

function VariantPicker({
  value,
  onChange,
}: {
  value: Variant
  onChange: (v: Variant) => void
}) {
  return (
    <View style={shell.picker}>
      {VARIANTS.map((v) => {
        const active = v.id === value
        return (
          <Pressable
            key={v.id}
            onPress={() => onChange(v.id)}
            style={[shell.chip, active && shell.chipActive]}
          >
            <Text style={[shell.chipText, active && shell.chipTextActive]}>{v.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function BenchmarkRun({
  variant,
  onComplete,
}: {
  variant: Variant
  onComplete: (measurements: number[]) => void
}) {
  const { isComplete, currentRun, totalRuns, itemsCount, renderKey, measurements } = useBenchmark()

  const reported = useRef(false)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  useEffect(() => {
    if (isComplete && !reported.current) {
      reported.current = true
      onCompleteRef.current(measurements)
    }
  }, [isComplete, measurements])

  return (
    <>
      {!isComplete && (
        <View style={shell.statsContainer}>
          <Text style={shell.statsText}>
            cycle {currentRun + 1} / {totalRuns} · {variant}
          </Text>
        </View>
      )}
      {isComplete && (
        <View style={shell.statsContainer}>
          <Text style={shell.statsText}>done · {variant}</Text>
        </View>
      )}
      <ScrollView
        key={renderKey}
        contentContainerStyle={shell.scrollView}
        showsVerticalScrollIndicator={false}
      >
        {Array.from({ length: itemsCount }, (_, i) => (
          <Item key={i} index={i} variant={variant} />
        ))}
      </ScrollView>
    </>
  )
}

function Summary({ sessions, onReset }: { sessions: Session[]; onReset: () => void }) {
  const rows = useMemo(() => {
    const byVariant = new Map<Variant, number[]>()
    for (const s of sessions) {
      const arr = byVariant.get(s.variant) ?? []
      arr.push(...s.measurements)
      byVariant.set(s.variant, arr)
    }
    return VARIANTS.map((v) => ({
      id: v.id,
      label: v.label,
      ...describe(byVariant.get(v.id) ?? []),
    }))
  }, [sessions])

  useEffect(() => {
    console.log(`[BENCH] summary: ${JSON.stringify(rows)}`)
  }, [rows])

  return (
    <View style={{ flex: 1 }}>
      <View style={shell.statsContainer}>
        <Text style={shell.statsText}>All variants complete</Text>
        <Text style={shell.statsSubtext}>{sessions.length} sessions logged</Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {rows.map((r) => (
          <View key={r.id} style={shell.summaryRow}>
            <Text style={shell.summaryLabel}>{r.label}</Text>
            <Text style={shell.summaryStat}>
              mean {r.mean.toFixed(2)} · median {r.median.toFixed(2)} · trim{' '}
              {r.trimmedMean.toFixed(2)}
            </Text>
            <Text style={shell.summarySub}>
              p95 {r.p95.toFixed(2)} · σ {r.stddev.toFixed(2)} · n={r.n}
            </Text>
          </View>
        ))}
      </ScrollView>
      <Pressable style={shell.cta} onPress={onReset}>
        <Text style={shell.ctaText}>← back to menu</Text>
      </Pressable>
    </View>
  )
}

function Item({ index, variant }: { index: number; variant: Variant }) {
  switch (variant) {
    case 'stylesheet':
      return (
        <View style={ss.item}>
          <Text style={ss.text}>{index}</Text>
        </View>
      )
    case 'stylesheet-array':
      return (
        <View style={[ssa.size, ssa.bg, ssa.radius, ssa.center]}>
          <Text style={[ssa.textColor, ssa.textWeight, ssa.textSize]}>{index}</Text>
        </View>
      )
    case 'object-array':
      return (
        <View style={[oa.size, oa.bg, oa.radius, oa.center]}>
          <Text style={[oa.textColor, oa.textWeight, oa.textSize]}>{index}</Text>
        </View>
      )
    case 'long-array':
      return (
        <View
          style={[
            la.flex,
            la.width,
            la.height,
            la.bg,
            la.radius,
            la.alignCenter,
            la.justifyCenter,
            la.margin,
            la.padding,
          ]}
        >
          <Text style={[la.textColor, la.textWeight, la.textSize]}>{index}</Text>
        </View>
      )
    case 'unistyles':
      return (
        <View style={us.item}>
          <Text style={us.text}>{index}</Text>
        </View>
      )
    case 'uniwind':
      return (
        <View className="w-[32%] h-25 rounded-2xl bg-primary items-center justify-center">
          <Text className="text-typography font-bold text-base">{index}</Text>
        </View>
      )
  }
}

const ss = StyleSheet.create({
  item: {
    width: '32%',
    height: 100,
    borderRadius: 16,
    backgroundColor: '#00a8ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { color: '#000', fontSize: 16, fontWeight: 'bold' },
})

const ssa = StyleSheet.create({
  size: { width: '32%', height: 100 },
  bg: { backgroundColor: '#00a8ff' },
  radius: { borderRadius: 16 },
  center: { alignItems: 'center', justifyContent: 'center' },
  textColor: { color: '#000' },
  textWeight: { fontWeight: 'bold' },
  textSize: { fontSize: 16 },
  altA: { backgroundColor: '#00a8ff' },
  altB: { backgroundColor: '#0077cc' },
})

const oa = {
  size: { width: '32%' as const, height: 100 },
  bg: { backgroundColor: '#00a8ff' },
  radius: { borderRadius: 16 },
  center: { alignItems: 'center' as const, justifyContent: 'center' as const },
  textColor: { color: '#000' },
  textWeight: { fontWeight: 'bold' as const },
  textSize: { fontSize: 16 },
}

const la = StyleSheet.create({
  flex: { flexShrink: 0 },
  width: { width: '32%' },
  height: { height: 100 },
  bg: { backgroundColor: '#00a8ff' },
  radius: { borderRadius: 16 },
  alignCenter: { alignItems: 'center' },
  justifyCenter: { justifyContent: 'center' },
  margin: { margin: 0 },
  padding: { padding: 0 },
  textColor: { color: '#000' },
  textWeight: { fontWeight: 'bold' },
  textSize: { fontSize: 16 },
})

const us = UStyleSheet.create((theme) => ({
  item: {
    width: '32%',
    height: 100,
    borderRadius: 16,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    color: theme.colors.typography,
    fontSize: 16,
    fontWeight: 'bold',
  },
}))

const shell = StyleSheet.create({
  container: { flex: 1, marginTop: 60, paddingHorizontal: 12 },
  header: {
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 12,
    color: '#000',
  },
  controls: { gap: 8, marginBottom: 8 },
  cta: {
    backgroundColor: '#111',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  ctaText: { color: '#fff', fontWeight: '600' },
  subtle: { fontSize: 12, color: '#666', textAlign: 'center', marginTop: 4 },
  picker: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#eee',
  },
  chipActive: { backgroundColor: '#111' },
  chipText: { fontSize: 12, color: '#333' },
  chipTextActive: { color: '#fff', fontWeight: '600' },
  scrollView: { gap: 8, flexDirection: 'row', flexWrap: 'wrap' },
  statsContainer: { padding: 10, backgroundColor: '#f0f0f0', borderRadius: 8, marginBottom: 8 },
  statsText: { fontSize: 14, fontWeight: '600', textAlign: 'center', color: '#000' },
  statsSubtext: { fontSize: 12, color: '#444', textAlign: 'center', marginTop: 4 },
  summaryRow: { padding: 10, backgroundColor: '#fafafa', borderRadius: 8, marginBottom: 6 },
  summaryLabel: { fontSize: 14, fontWeight: '600', color: '#000', marginBottom: 4 },
  summaryStat: { fontSize: 13, color: '#000' },
  summarySub: { fontSize: 12, color: '#666' },
})

export default App
