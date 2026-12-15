/**
 * Utilitários puros para grade de calendário da Agenda, navegação por período
 * e projeção de sessões futuras de mensalidades ativas antes da virada do mês.
 */

export type AgendaViewMode = 'day' | 'week' | 'month'

export interface MonthGridCell {
    date: Date
    dateStr: string
    day: number
    monthShort: string
    isOutsideMonth: boolean
}

const MONTH_SHORT_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export function formatLocalDate(date: Date): string {
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const d = String(date.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
}

/**
 * Calcula a grade completa do mês (múltiplo de 7 células), incluindo os dias
 * finais do mês anterior e os dias iniciais do mês seguinte.
 */
export function getMonthGridRange(
    year: number,
    monthIndex0: number
): { gridStart: Date; gridEnd: Date; cells: MonthGridCell[] } {
    const firstOfMonth = new Date(year, monthIndex0, 1)
    const lastOfMonth = new Date(year, monthIndex0 + 1, 0)

    const leadingDays = firstOfMonth.getDay() // 0 (Dom) .. 6 (Sáb)
    const trailingDays = 6 - lastOfMonth.getDay()

    const gridStart = new Date(year, monthIndex0, 1 - leadingDays, 0, 0, 0, 0)
    const gridEnd = new Date(year, monthIndex0, lastOfMonth.getDate() + trailingDays, 23, 59, 59, 999)

    const cells: MonthGridCell[] = []
    const cursor = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate())
    const endDay = new Date(gridEnd.getFullYear(), gridEnd.getMonth(), gridEnd.getDate())

    while (cursor <= endDay) {
        const cellDate = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate())
        cells.push({
            date: cellDate,
            dateStr: formatLocalDate(cellDate),
            day: cellDate.getDate(),
            monthShort: MONTH_SHORT_PT[cellDate.getMonth()],
            isOutsideMonth: cellDate.getMonth() !== monthIndex0 || cellDate.getFullYear() !== year
        })
        cursor.setDate(cursor.getDate() + 1)
    }

    return { gridStart, gridEnd, cells }
}

/**
 * Retorna os 'YYYY-MM-01' dos meses futuros contidos no intervalo [start, end]
 * cujo mês é estritamente posterior ao mês atual de `todayStr`.
 */
export function getFutureMonthStartsInRange(start: Date, end: Date, todayStr: string): string[] {
    const currentMonthKey = todayStr.slice(0, 7) // 'YYYY-MM'
    const result: string[] = []

    const cursor = new Date(start.getFullYear(), start.getMonth(), 1)
    const endMonth = new Date(end.getFullYear(), end.getMonth(), 1)

    while (cursor <= endMonth) {
        const ym = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`
        if (ym > currentMonthKey) {
            result.push(`${ym}-01`)
        }
        cursor.setMonth(cursor.getMonth() + 1)
    }

    return result
}

/**
 * Avança ou recua `dateStr` de acordo com o modo de visualização ativo.
 */
export function stepDateByViewMode(dateStr: string, viewMode: AgendaViewMode, delta: -1 | 1): string {
    const [y, m, d] = dateStr.split('-').map(Number)
    if (viewMode === 'day') {
        return formatLocalDate(new Date(y, m - 1, d + delta))
    }
    if (viewMode === 'week') {
        return formatLocalDate(new Date(y, m - 1, d + delta * 7))
    }
    // month: preserva o dia quando existe no mês destino; senão usa o último dia do mês destino
    const targetMonthDate = new Date(y, m - 1 + delta, 1)
    const daysInTargetMonth = new Date(targetMonthDate.getFullYear(), targetMonthDate.getMonth() + 1, 0).getDate()
    const safeDay = Math.min(d, daysInTargetMonth)
    return formatLocalDate(new Date(targetMonthDate.getFullYear(), targetMonthDate.getMonth(), safeDay))
}

export interface SubscriptionProjectionSource {
    id: string
    pet_id: string
    total_price: number | null
    preferred_day_of_week: number | null
    preferred_days_of_week: number[] | null
    preferred_time: string | null
    pets: any
    package_credits: Array<{
        service_id: string
        total_quantity: number | null
        preferred_days_of_week: number[] | null
        preferred_time: string | null
        recurrence_type: string | null
        services: any
    }> | null
}

/**
 * Projeta os agendamentos futuros de mensalidades ativas (não pausadas) para meses
 * futuros que ainda não tiveram `generate_subscription_sessions_for_month` executado.
 * Não altera o banco de dados.
 */
export function buildProjectedSubscriptionAppointments(params: {
    subscriptions: SubscriptionProjectionSource[]
    futureMonthStarts: string[]
    existingSessionKeys: Set<string>
    existingApptKeys: Set<string>
    rangeStartStr: string
    rangeEndStr: string
}): any[] {
    const {
        subscriptions,
        futureMonthStarts,
        existingSessionKeys,
        existingApptKeys,
        rangeStartStr,
        rangeEndStr
    } = params

    const projected: any[] = []

    for (const monthStart of futureMonthStarts) {
        const [y, m] = monthStart.split('-').map(Number)
        const monthFirstDate = new Date(y, m - 1, 1)
        const monthFirstDow = monthFirstDate.getDay()
        const monthLastDay = new Date(y, m, 0).getDate()
        const ymPrefix = `${y}-${String(m).padStart(2, '0')}`

        for (const sub of subscriptions) {
            const credits = sub.package_credits || []
            for (const credit of credits) {
                if (!credit.service_id) continue

                const sessionKey = `${sub.id}|${credit.service_id}|${monthStart}`
                if (existingSessionKeys.has(sessionKey)) continue

                const days =
                    credit.preferred_days_of_week && credit.preferred_days_of_week.length > 0
                        ? credit.preferred_days_of_week
                        : sub.preferred_days_of_week && sub.preferred_days_of_week.length > 0
                            ? sub.preferred_days_of_week
                            : sub.preferred_day_of_week !== null && sub.preferred_day_of_week !== undefined
                                ? [sub.preferred_day_of_week]
                                : []

                const timeRaw = credit.preferred_time || sub.preferred_time
                if (!days.length || !timeRaw) continue

                const timeParts = String(timeRaw).trim().split(':')
                const hh = (timeParts[0] || '09').padStart(2, '0')
                const mm = (timeParts[1] || '00').padStart(2, '0')
                const ss = (timeParts[2] || '00').padStart(2, '0')
                const normalizedTime = `${hh}:${mm}:${ss}`

                const targetQty = credit.recurrence_type === 'weekly'
                    ? 99
                    : Math.max(1, Number(credit.total_quantity) || 1)

                // Gera datas candidatas na mesma ordem cronológica da RPC SQL
                const candidateDates: string[] = []
                const seenDates = new Set<string>()
                let weeksAhead = 0
                while (candidateDates.length < targetQty && weeksAhead <= 6) {
                    let exceededMonth = false
                    for (const dow of days) {
                        if (candidateDates.length >= targetQty) break
                        const dayOffset = (dow - monthFirstDow + 7) % 7
                        const dayNum = 1 + dayOffset + weeksAhead * 7
                        if (dayNum > monthLastDay) {
                            exceededMonth = true
                            break
                        }
                        const dateStr = `${ymPrefix}-${String(dayNum).padStart(2, '0')}`
                        if (!seenDates.has(dateStr)) {
                            seenDates.add(dateStr)
                            candidateDates.push(dateStr)
                        }
                    }
                    if (exceededMonth) break
                    weeksAhead++
                }

                const totalSessionsInMonth = candidateDates.length
                const svcObj = Array.isArray(credit.services) ? credit.services[0] : credit.services
                const petObj = Array.isArray(sub.pets) ? sub.pets[0] : sub.pets
                const price = sub.total_price ?? svcObj?.base_price ?? 0

                candidateDates.forEach((dateStr, idx) => {
                    if (dateStr < rangeStartStr || dateStr > rangeEndStr) return
                    const apptKey = `${sub.pet_id}|${credit.service_id}|${dateStr}`
                    if (existingApptKeys.has(apptKey)) return

                    projected.push({
                        id: `proj-${sub.id}-${credit.service_id}-${dateStr}`,
                        pet_id: sub.pet_id,
                        service_id: credit.service_id,
                        scheduled_at: new Date(`${dateStr}T${normalizedTime}-03:00`).toISOString(),
                        status: 'pending',
                        notes: 'Agendamento previsto da mensalidade ativa (efetivado automaticamente no dia 1º do mês).',
                        calculated_price: price,
                        final_price: price,
                        payment_status: 'pending',
                        is_package: true,
                        is_subscription_session: true,
                        is_projected_subscription: true,
                        subscription_package_id: sub.id,
                        subscription_price: sub.total_price,
                        session_number: idx + 1,
                        total_sessions: totalSessionsInMonth,
                        pets: petObj,
                        services: svcObj
                    })
                })
            }
        }
    }

    return projected
}
