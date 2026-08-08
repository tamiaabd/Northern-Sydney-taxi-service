"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import {
  COMPANY_CONTENT_COLLECTION,
  COMPANY_CONTENT_DOCUMENT_ID,
  defaultCompanyContent,
  normalizeCompanyContent,
  type CompanyContent,
} from "@/features/company-content/content";
import { getClientDb, isFirebaseConfigured } from "@/lib/firebase";

interface CompanyContentState {
  content: CompanyContent;
  error: string | null;
  isLoading: boolean;
}

export function useCompanyContent(): CompanyContentState {
  const [state, setState] = useState<CompanyContentState>({
    content: defaultCompanyContent,
    error: null,
    isLoading: isFirebaseConfigured,
  });

  useEffect(() => {
    if (!isFirebaseConfigured) {
      return;
    }

    const db = getClientDb();
    const contentRef = doc(db, COMPANY_CONTENT_COLLECTION, COMPANY_CONTENT_DOCUMENT_ID);

    return onSnapshot(
      contentRef,
      (snapshot) => {
        setState({
          content: snapshot.exists()
            ? normalizeCompanyContent(snapshot.data())
            : defaultCompanyContent,
          error: null,
          isLoading: false,
        });
      },
      (snapshotError) => {
        setState({
          content: defaultCompanyContent,
          error: snapshotError.message,
          isLoading: false,
        });
      },
    );
  }, []);

  return state;
}
