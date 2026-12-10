import { NextRequest, NextResponse } from 'next/server'
import { sendVaccineReminders } from '@/app/actions/vaccine'
import { checkBrazilCronWindow } from '@/lib/cron-guard'

function isAuthorized(req: NextRequest): boolean {
    const userAgent = req.headers.get('user-agent') || ''
    if (userAgent.startsWith('vercel-cron')) return true

    const cronSecret = process.env.CRON_SECRET || process.env.N8N_WEBHOOK_SECRET
    if (!cronSecret) return true

    const authHeader = req.headers.get('authorization')
    if (authHeader === `Bearer ${cronSecret}`) return true

    const secretQuery = req.nextUrl.searchParams.get('secret')
    if (secretQuery === cronSecret) return true

    return false
}

/**
 * Endpoint de Cron para disparar lembretes de vacinas a vencer.
 * Dispara tanto para vacinas que vencem em 7 dias quanto para vacinas que vencem hoje.
 * 100% autônomo via Z-API sem dependência de N8N.
 *
 * Chamada:
 * GET /api/vaccines/cron
 * Headers: Authorization: Bearer <CRON_SECRET>
 */
export async function GET(req: NextRequest) {
    if (!isAuthorized(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const force = req.nextUrl.searchParams.get('force') === 'true'
        if (!force) {
            const windowCheck = checkBrazilCronWindow(9, 13)
            if (!windowCheck.allowed) {
                console.warn(`[API vaccines/cron GET] Disparo ignorado fora da janela (9h-13h BRT). Atual: ${windowCheck.currentTimeBRT} BRT`)
                return NextResponse.json({
                    success: true,
                    skipped: true,
                    count: 0,
                    message: `Disparo automático ignorado: horário atual (${windowCheck.currentTimeBRT} BRT) fora da janela permitida (9h–13h BRT). Use force=true para forçar.`
                })
            }
        }

        const orgId = req.nextUrl.searchParams.get('org_id') || undefined

        // Dispara com 7 dias de antecedência
        const res7Days = await sendVaccineReminders(orgId, 7)
        // Dispara para o próprio dia de vencimento (hoje)
        const resToday = await sendVaccineReminders(orgId, 0)

        const totalSent = (res7Days.count || 0) + (resToday.count || 0)

        return NextResponse.json({
            success: true,
            totalSent,
            in7Days: res7Days,
            today: resToday,
            message: `${totalSent} lembrete(s) de vacina processado(s) com sucesso.`
        })
    } catch (error: any) {
        console.error('[API vaccines/cron GET] Erro:', error)
        return NextResponse.json({ success: false, error: error.message }, { status: 500 })
    }
}

export async function POST(req: NextRequest) {
    if (!isAuthorized(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const body = await req.json().catch(() => ({}))
        const force = body.force === true || req.nextUrl.searchParams.get('force') === 'true'
        if (!force) {
            const windowCheck = checkBrazilCronWindow(9, 13)
            if (!windowCheck.allowed) {
                console.warn(`[API vaccines/cron POST] Disparo ignorado fora da janela (9h-13h BRT). Atual: ${windowCheck.currentTimeBRT} BRT`)
                return NextResponse.json({
                    success: true,
                    skipped: true,
                    count: 0,
                    message: `Disparo automático ignorado: horário atual (${windowCheck.currentTimeBRT} BRT) fora da janela permitida (9h–13h BRT). Use force=true para forçar.`
                })
            }
        }

        const orgId = body.org_id
        const daysAhead = typeof body.days_ahead === 'number' ? body.days_ahead : 7

        const res = await sendVaccineReminders(orgId, daysAhead)
        return NextResponse.json(res)
    } catch (error: any) {
        console.error('[API vaccines/cron POST] Erro:', error)
        return NextResponse.json({ success: false, error: error.message }, { status: 500 })
    }
}
