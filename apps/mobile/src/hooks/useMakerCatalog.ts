import { useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { commonsKeys, fetchCatalog, nextCatalogPage } from '../services/commons/commonsApi';
import type { CatalogState } from '../services/commons/types';

export function useMakerCatalog(accountId: string | number | undefined, slug?: string, state?: CatalogState) {
  const query = useInfiniteQuery({
    queryKey: [...commonsKeys.catalog(accountId, slug), state],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => fetchCatalog(slug!, pageParam, state),
    getNextPageParam: page => nextCatalogPage(page.next),
    enabled: !!accountId && !!slug,
  });
  const { refetch } = query;
  useFocusEffect(useCallback(() => { if (accountId && slug) void refetch(); }, [accountId, slug, refetch]));
  return { ...query, pieces: query.data?.pages.flatMap(page => page.results) ?? [] };
}
