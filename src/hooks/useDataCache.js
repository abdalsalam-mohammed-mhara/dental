/**
 * useDataCache – lightweight stale-while-revalidate cache for localStorage data.
 *
 * Instead of adding the full React Query library, this zero-dependency hook
 * gives us the critical benefits:
 *   1. Data is shown immediately from localStorage (stale).
 *   2. A background refetch is triggered automatically every `staleTime` ms.
 *   3. The fetcher only runs when the component is mounted (no leaked requests).
 *
 * Usage:
 *   const { data, isLoading, refetch } = useDataCache('patients', () => getCustomers(branchId), {
 *     staleTime: 5 * 60 * 1000, // 5 minutes
 *   });
 */
import { useState, useEffect, useCallback, useRef } from 'react';

const useDataCache = (key, fetcher, options = {}) => {
    const { staleTime = 5 * 60 * 1000, enabled = true } = options;

    // Initialise from localStorage immediately (synchronous)
    const [data, setData] = useState(() => {
        try {
            const cached = localStorage.getItem(key);
            return cached ? JSON.parse(cached) : [];
        } catch {
            return [];
        }
    });
    const [isLoading, setIsLoading] = useState(false);
    const lastFetchRef = useRef(0);
    const mountedRef = useRef(true);

    const refetch = useCallback(async () => {
        if (!enabled) return;
        setIsLoading(true);
        try {
            const freshData = await fetcher();
            if (mountedRef.current) {
                setData(freshData);
                lastFetchRef.current = Date.now();
                // Also update localStorage so other components see fresh data
                try {
                    localStorage.setItem(key, JSON.stringify(freshData));
                } catch { /* quota exceeded – ignore */ }
            }
        } catch (err) {
            console.warn(`[useDataCache] Error fetching "${key}":`, err);
        } finally {
            if (mountedRef.current) setIsLoading(false);
        }
    }, [key, fetcher, enabled]);

    // Auto-revalidate when stale
    useEffect(() => {
        if (!enabled) return;
        const now = Date.now();
        if (now - lastFetchRef.current > staleTime) {
            refetch();
        }
        const interval = setInterval(() => {
            if (Date.now() - lastFetchRef.current > staleTime) {
                refetch();
            }
        }, staleTime);
        return () => clearInterval(interval);
    }, [refetch, staleTime, enabled]);

    // Cleanup
    useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
    }, []);

    return { data, isLoading, refetch };
};

export default useDataCache;
