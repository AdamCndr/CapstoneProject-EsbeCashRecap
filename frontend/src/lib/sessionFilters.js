import { todayISO } from './uiData';

/** Check whether a transaction belongs to targetDate by transaction date or save date. */
export function isTransactionOnDate(t, targetDate) {
    if (!targetDate) return true;
    if (String(t?.date || '') === targetDate) return true;
    if (t?.createdAt) {
        const created = new Date(t.createdAt);
        if (!Number.isNaN(created.getTime()) && created.toLocaleDateString('sv-SE') === targetDate) {
            return true;
        }
    }
    return false;
}

/** Filter transaksi untuk sesi aktif (fallback shift bila sesi belum ada). */
export function filterTransactionsForSession(transactions, activeSession, fallbackShift = null) {
    if (!Array.isArray(transactions) || transactions.length === 0) return [];
    const today = todayISO();
    if (!activeSession) {
        if (!fallbackShift) return [];
        return transactions.filter(
            (t) => isTransactionOnDate(t, today) && String(t.shift || '').toLowerCase() === String(fallbackShift).toLowerCase(),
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

        return isTransactionOnDate(t, today);
    });
}
