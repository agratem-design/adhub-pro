import { useState, useEffect } from 'react';
import {
  getCachedBankSuggestions,
  getCachedReceiverSuggestions,
  refreshFinancialSuggestions,
  recordRecentSuggestion,
  SuggestionOption,
} from '@/services/billingSuggestionsService';

export function useFinancialSuggestions() {
  const [banks, setBanks] = useState<SuggestionOption[]>(() => getCachedBankSuggestions());
  const [receivers, setReceivers] = useState<SuggestionOption[]>(() => getCachedReceiverSuggestions());
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);

    refreshFinancialSuggestions()
      .then(({ banks: freshBanks, receivers: freshReceivers }) => {
        if (!isMounted) return;
        if (freshBanks && freshBanks.length > 0) setBanks(freshBanks);
        if (freshReceivers && freshReceivers.length > 0) setReceivers(freshReceivers);
      })
      .catch((err) => {
        console.warn('Error loading financial suggestions:', err);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  return {
    banks,
    receivers,
    isLoading,
    recordRecentBank: (bank: string) => recordRecentSuggestion('bank', bank),
    recordRecentReceiver: (receiver: string) => recordRecentSuggestion('receiver', receiver),
  };
}
