import { NextRequest, NextResponse } from 'next/server'
import { sendVaccineReminders } from '@/app/actions/vaccine'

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
        const orgId = body.org_id
        const daysAhead = typeof body.days_ahead === 'number' ? body.days_ahead : 7

        const res = await sendVaccineReminders(orgId, daysAhead)
        return NextResponse.json(res)
    } catch (error: any) {
        console.error('[API vaccines/cron POST] Erro:', error)
        return NextResponse.json({ success: false, error: error.message }, { status: 500 })
    }
}
