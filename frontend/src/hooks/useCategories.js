import { useQuery } from "@tanstack/react-query";
import { fetchCategories, fetchCategory } from "../api/categories";

export function useCategories() {
  return useQuery({
    queryKey: ["categories"],
    queryFn: fetchCategories,
    staleTime: 60_000,
  });
}

export function useCategory(categoryId) {
  return useQuery({
    queryKey: ["category", categoryId],
    queryFn: () => fetchCategory(categoryId),
    enabled: Boolean(categoryId),
    staleTime: 60_000,
  });
}