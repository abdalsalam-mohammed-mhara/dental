import { getBranches, addBranch } from './storage';

export const initializeDefaultBranch = async () => {
  try {
    const branches = await getBranches();
    
    if (branches.length === 0) {
      console.log('Creating default branch...');
      const defaultBranch = {
        name: 'الفرع الرئيسي',
        location: 'الموقع الرئيسي',
        phone: '',
        manager: ''
      };
      
      const result = await addBranch(defaultBranch);
      console.log('Default branch created with ID:', result.id);
      return result.id;
    } else {
      console.log('Branches already exist:', branches.length);
      return branches[0].id;
    }
  } catch (error) {
    console.error('Error initializing branches:', error);
    return null;
  }
};
