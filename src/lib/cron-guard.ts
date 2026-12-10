/**
 * Verifica se o horário atual em Brasília (America/Sao_Paulo) está dentro
 * da janela permitida [startHour, endHour) para disparos automáticos de WhatsApp.
 * Impede envios acidentais à noite ou de madrugada caso algum agendador atrase.
 */
export function checkBrazilCronWindow(
    startHour: number,
    endHour: number,
    now: Date = new Date()
): { allowed: boolean; currentHour: number; currentTimeBRT: string } {
    const hourFormatter = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        hour12: false
    })
    const timeFormatter = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    })

    const rawHour = Number(hourFormatter.format(now))
    const currentHour = rawHour === 24 ? 0 : rawHour
    const currentTimeBRT = timeFormatter.format(now)
    const allowed = currentHour >= startHour && currentHour < endHour

    return { allowed, currentHour, currentTimeBRT }
}
