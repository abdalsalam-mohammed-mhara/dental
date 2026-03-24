// context/BranchContext.js
import React, { createContext, useState, useContext, useEffect } from 'react';
import firebaseService from '../services/firebaseService';
import { loadClinicDataFromFirebase } from '../utils/storage';

const BranchContext = createContext();

export const useBranch = () => {
  const context = useContext(BranchContext);
  if (!context) {
    throw new Error('useBranch must be used within BranchProvider');
  }
  return context;
};

export const BranchProvider = ({ children, onBranchSwitch }) => {

  const [branches, setBranches] = useState(() => {
    const cached = localStorage.getItem('branches');
    return cached ? JSON.parse(cached) : [];
  });

  const [activeBranch, setActiveBranch] = useState(() => {
    const savedBranchId = localStorage.getItem('activeBranchId');
    const cached = localStorage.getItem('branches');
    const branchesData = cached ? JSON.parse(cached) : [];

    if (savedBranchId) {
      return branchesData.find(b => b.id === savedBranchId) || { id: savedBranchId, name: 'جاري التحميل...' };
    }
    return branchesData.length > 0 ? branchesData[0] : null;
  });

  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadBranches();
  }, []);

  const loadBranches = async () => {
    try {
      const orgId = localStorage.getItem('currentOrgId');
      let branchesData = [];

      if (orgId) {
        // Fetch branches from Firebase for the current org
        branchesData = await firebaseService.getOrgBranches(orgId);
        // Cache in localStorage
        localStorage.setItem('branches', JSON.stringify(branchesData));
      } else {
        // Fallback: read from localStorage cache
        const cached = localStorage.getItem('branches');
        branchesData = cached ? JSON.parse(cached) : [];
      }

      setBranches(branchesData);

      // Get active branch from localStorage or use first branch
      const savedBranchId = localStorage.getItem('activeBranchId');
      let active = null;

      if (savedBranchId) {
        active = branchesData.find(b => b.id === savedBranchId);
      }

      if (!active && branchesData.length > 0) {
        active = branchesData[0];
      }

      if (active) {
        setActiveBranch(active);
        localStorage.setItem('activeBranchId', active.id);
      }
    } catch (error) {
      console.error('Error loading branches:', error);
    } finally {
      setLoading(false);
    }
  };

  const switchBranch = async (branchId) => {
    const branch = branches.find(b => b.id === branchId);
    if (branch) {
      const orgId = localStorage.getItem('currentOrgId');

      // Update state and storage
      setActiveBranch(branch);
      localStorage.setItem('activeBranchId', branchId);

      // Load data for the new branch if orgId is available
      if (orgId) {
        await loadClinicDataFromFirebase(orgId, branchId);
      }

      // Instead of reload(), notify parent to update user state (triggers key rotation)
      if (onBranchSwitch) {
        onBranchSwitch(branchId);
      } else {
        // Fallback if prop not provided (safe default)
        window.location.reload();
      }
    }
  };

  const refreshBranches = async () => {
    await loadBranches();
  };

  const value = {
    branches,
    activeBranch,
    loading,
    switchBranch,
    refreshBranches
  };

  return (
    <BranchContext.Provider value={value}>
      {children}
    </BranchContext.Provider>
  );
};
