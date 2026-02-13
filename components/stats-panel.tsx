"use client"

import { Activity, Bed, Building2, HeartPulse } from "lucide-react"

interface StatsPanelProps {
  activeAmbulances: number
  totalAmbulances: number
  traumaBeds: number
  erBeds: number
  patientsSaved: number
}

function StatCard({
  icon,
  label,
  value,
  subValue,
  color,
}: {
  icon: React.ReactNode
  label: string
  value: string | number
  subValue?: string
  color: string
}) {
  return (
    <div className="flex items-center gap-3 py-2">
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
        style={{ backgroundColor: `${color}20`, color }}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-lg font-semibold leading-tight text-foreground">
          {value}
          {subValue && (
            <span className="ml-1 text-xs font-normal text-muted-foreground">
              {subValue}
            </span>
          )}
        </p>
      </div>
    </div>
  )
}

export function StatsPanel({
  activeAmbulances,
  totalAmbulances,
  traumaBeds,
  erBeds,
  patientsSaved,
}: StatsPanelProps) {
  return (
    <div className="glass-panel absolute right-4 top-4 z-[1000] w-64 rounded-2xl p-4 shadow-2xl">
      <div className="mb-3 flex items-center gap-2">
        <div className="h-2 w-2 animate-pulse rounded-full bg-chart-2" />
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Live Dashboard
        </h2>
      </div>

      <div className="space-y-1 divide-y divide-border/40">
        <StatCard
          icon={<Activity className="h-4 w-4" />}
          label="Active Ambulances"
          value={activeAmbulances}
          subValue={`/ ${totalAmbulances}`}
          color="hsl(199 89% 48%)"
        />
        <StatCard
          icon={<Bed className="h-4 w-4" />}
          label="Trauma Beds"
          value={traumaBeds}
          subValue="available"
          color="hsl(38 92% 50%)"
        />
        <StatCard
          icon={<Building2 className="h-4 w-4" />}
          label="ER Beds"
          value={erBeds}
          subValue="available"
          color="hsl(142 71% 45%)"
        />
        <StatCard
          icon={<HeartPulse className="h-4 w-4" />}
          label="Patients Saved"
          value={patientsSaved}
          color="hsl(0 72% 51%)"
        />
      </div>
    </div>
  )
}
