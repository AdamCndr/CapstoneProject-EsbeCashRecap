import { todayISO } from './uiData';

/** Filter transaksi untuk sesi aktif (fallback shift bila sesi belum ada). */
export function filterTransactionsForSession(transactions, activeSession, fallbackShift = null) {
    if (!Array.isArray(transactions) || transactions.length === 0) return [];
    if (!activeSession) {
        if (!fallbackShift) return [];
        const today = todayISO();
        return transactions.filter(
            (t) => t.date === today && String(t.shift || '').toLowerCase() === String(fallbackShift).toLowerCase(),
        );
    }

    const sessionId = activeSession.id ? String(activeSession.id) : null;
    const sessionShift = String(activeSession.shift || '').toLowerCase();

    return transactions.filter((t) => {
        const trxSessionId = t.sessionId || t.session_id;
        if (sessionId && trxSessionId) {
            return String(trxSessionId) === sessionId;
        }

        const trxShift = String(t.shift || '').toLowerCase();
        if (sessionShift && trxShift !== sessionShift) return false;

        return String(t.date || '') === todayISO();
    });
}
