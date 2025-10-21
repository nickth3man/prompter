import React, { useState, useEffect, useMemo, useCallback, useRef, useReducer } from 'react';
import Head from 'next/head';
import {
  Search, Plus, LayoutGrid, List, Table as TableIcon, Moon, Sun,
  Star, MoreVertical, Tag, Filter, Download, Upload, Trash2, Edit,
  Check, X, Copy, ChevronDown, ChevronUp, FileJson, FileType, FileText,
  AlertCircle, RefreshCw, Settings, BarChart3, Clock, User, ExternalLink
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
import { saveAs } from 'file-saver';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** --- Utility Functions --- **/
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Enhanced error handling with user-friendly messages
function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'An unexpected error occurred';
}

// Debounce utility for performance optimization
function debounce<T extends (...args: any[]) => any>(func: T, wait: number): T {
  let timeout: NodeJS.Timeout;
  return ((...args: Parameters<T>) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  }) as T;
}

/** --- Types --- **/
type ViewMode = 'grid' | 'list' | 'table';
type SortOption = 'dateNewest' | 'dateOldest' | 'titleAZ' | 'titleZA' | 'usageMost' | 'usageLeast';
type Category = 'System' | 'Few-Shot' | 'Chain-of-Thought' | 'Custom';
type ExportFormat = 'json' | 'csv' | 'md';

interface PromptMetadata {
  author?: string;
  version?: string;
  notes?: string;
  lastUsed?: string;
  rating?: number;
}

interface Prompt {
  id: string;
  title: string;
  content: string;
  description: string;
  category: Category;
  tags: string[];
  favorite: boolean;
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
  usageCount: number;
  metadata: PromptMetadata;
}

interface AppState {
  prompts: Prompt[];
  isLoading: boolean;
  error: string | null;
}

type AppAction = 
  | { type: 'SET_PROMPTS'; payload: Prompt[] }
  | { type: 'ADD_PROMPT'; payload: Prompt }
  | { type: 'UPDATE_PROMPT'; payload: Prompt }
  | { type: 'DELETE_PROMPT'; payload: string }
  | { type: 'SET_LOADING'; payload: boolean }
  | { type: 'SET_ERROR'; payload: string | null }
  | { type: 'TOGGLE_FAVORITE'; payload: string }
  | { type: 'INCREMENT_USAGE'; payload: string };

// Initial Data Sample with enhanced metadata
const MOCK_PROMPTS: Prompt[] = [
  {
    id: '1',
    title: 'Professional Translator',
    content: 'You are a professional translator. Translate the following text into [TARGET_LANGUAGE], maintaining the original tone and style.',
    description: 'General purpose translation system prompt.',
    category: 'System',
    tags: ['translation', 'utility'],
    favorite: true,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2).toISOString(),
    updatedAt: new Date().toISOString(),
    usageCount: 15,
    metadata: { author: 'Admin', version: '1.0', rating: 4.5 }
  },
  {
    id: '2',
    title: 'Code Refactoring Expert',
    content: 'Refactor the provided code to improve readability and performance without altering functionality. Explain your changes.',
    description: 'Helps clean up legacy code.',
    category: 'Chain-of-Thought',
    tags: ['coding', 'refactor', 'expert'],
    favorite: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5).toISOString(),
    updatedAt: new Date().toISOString(),
    usageCount: 8,
    metadata: { version: '1.2', rating: 4.2 }
  },
  {
    id: '3',
    title: 'Creative Writing Assistant',
    content: 'You are a creative writing assistant. Help develop engaging narratives while maintaining the author\'s voice.',
    description: 'Assists with creative writing projects.',
    category: 'Custom',
    tags: ['writing', 'creative', 'assistant'],
    favorite: true,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7).toISOString(),
    updatedAt: new Date().toISOString(),
    usageCount: 23,
    metadata: { author: 'Writing Team', version: '2.1', rating: 4.8 }
  }
];

const CATEGORIES: Category[] = ['System', 'Few-Shot', 'Chain-of-Thought', 'Custom'];

// State reducer for better state management
function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SET_PROMPTS':
      return { ...state, prompts: action.payload, isLoading: false };
    case 'ADD_PROMPT':
      return { ...state, prompts: [action.payload, ...state.prompts] };
    case 'UPDATE_PROMPT':
      return { 
        ...state, 
        prompts: state.prompts.map(p => p.id === action.payload.id ? action.payload : p) 
      };
    case 'DELETE_PROMPT':
      return { ...state, prompts: state.prompts.filter(p => p.id !== action.payload) };
    case 'TOGGLE_FAVORITE':
      return {
        ...state,
        prompts: state.prompts.map(p => 
          p.id === action.payload ? { ...p, favorite: !p.favorite } : p
        )
      };
    case 'INCREMENT_USAGE':
      return {
        ...state,
        prompts: state.prompts.map(p => 
          p.id === action.payload 
            ? { ...p, usageCount: p.usageCount + 1, metadata: { ...p.metadata, lastUsed: new Date().toISOString() } }
            : p
        )
      };
    case 'SET_LOADING':
      return { ...state, isLoading: action.payload };
    case 'SET_ERROR':
      return { ...state, error: action.payload, isLoading: false };
    default:
      return state;
  }
}

/** --- Enhanced Hooks --- **/

// Enhanced localStorage hook with error handling and loading states
function useLocalStorage<T>(key: string, initialValue: T): [T, (value: T | ((val: T) => T)) => void, boolean] {
  const [storedValue, setStoredValue] = useState<T>(initialValue);
  const [isLoading, setIsLoading] = useState(true);

  const isClient = typeof window !== 'undefined';

  useEffect(() => {
    if (!isClient) return;
    
    try {
      setIsLoading(true);
      const item = window.localStorage.getItem(key);
      if (item) {
        setStoredValue(JSON.parse(item));
      }
    } catch (error) {
      console.error('Error loading from localStorage:', error);
      // Fallback to initial value
    } finally {
      setIsLoading(false);
    }
  }, [key, isClient]);

  const setValue = useCallback((value: T | ((val: T) => T)) => {
    try {
      const valueToStore = value instanceof Function ? value(storedValue) : value;
      setStoredValue(valueToStore);
      if (isClient) {
        window.localStorage.setItem(key, JSON.stringify(valueToStore));
      }
    } catch (error) {
      console.error('Error saving to localStorage:', error);
    }
  }, [key, storedValue, isClient]);

  return [storedValue, setValue, isLoading];
}

// Toast notification hook
function useToast() {
  const [toasts, setToasts] = useState<Array<{ id: string; message: string; type: 'success' | 'error' | 'info' }>>([]);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = uuidv4();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3000);
  }, []);

  const ToastContainer = () => (
    <div className="fixed top-4 right-4 z-50 space-y-2">
      {toasts.map(toast => (
        <div
          key={toast.id}
          className={cn(
            "flex items-center gap-2 px-4 py-2 rounded-lg shadow-lg animate-in slide-in-from-right duration-300",
            toast.type === 'success' && "bg-green-500 text-white",
            toast.type === 'error' && "bg-red-500 text-white",
            toast.type === 'info' && "bg-blue-500 text-white"
          )}
        >
          {toast.type === 'success' && <Check className="h-4 w-4" />}
          {toast.type === 'error' && <AlertCircle className="h-4 w-4" />}
          {toast.type === 'info' && <ExternalLink className="h-4 w-4" />}
          <span className="text-sm">{toast.message}</span>
        </div>
      ))}
    </div>
  );

  return { showToast, ToastContainer };
}

/** --- Enhanced Sub-Components --- **/

// Enhanced Modal with better accessibility
const Modal = ({ 
  isOpen, 
  onClose, 
  title, 
  children, 
  className 
}: { 
  isOpen: boolean; 
  onClose: () => void; 
  title: string; 
  children: React.ReactNode; 
  className?: string;
}) => {
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    const handleClickOutside = (e: MouseEvent) => {
      if (modalRef.current && !modalRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    document.addEventListener('keydown', handleEscape);
    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto overflow-x-hidden bg-black/50 p-4 backdrop-blur-sm">
      <div 
        ref={modalRef}
        className={cn("relative w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 shadow-2xl", className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 p-4">
          <h3 id="modal-title" className="text-xl font-semibold text-slate-900 dark:text-white">{title}</h3>
          <button 
            onClick={onClose} 
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          {children}
        </div>
      </div>
    </div>
  );
};

// Loading spinner component
const LoadingSpinner = ({ size = 'md', className }: { size?: 'sm' | 'md' | 'lg'; className?: string }) => (
  <div className={cn("flex items-center justify-center", className)}>
    <div className={cn(
      "animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600",
      size === 'sm' && "h-4 w-4",
      size === 'md' && "h-8 w-8",
      size === 'lg' && "h-12 w-12"
    )} />
  </div>
);

// Error boundary component
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Error caught by boundary:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex items-center justify-center min-h-screen bg-slate-50 dark:bg-slate-950">
          <div className="text-center p-8 bg-white dark:bg-slate-900 rounded-xl shadow-lg max-w-md">
            <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Something went wrong</h2>
            <p className="text-slate-600 dark:text-slate-400 mb-4">{getErrorMessage(this.state.error)}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: null })}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg transition-colors"
            >
              Try again
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

/** --- Main Dashboard Component (Enhanced) --- **/
export default function PromptDashboard() {
  // --- State Management with Reducer ---
  const [state, dispatch] = useReducer(appReducer, {
    prompts: [],
    isLoading: true,
    error: null
  });

  const [prompts, setPrompts, isLoadingStorage] = useLocalStorage<Prompt[]>('prompts-data', MOCK_PROMPTS);
  const [isDarkMode, setIsDarkMode] = useLocalStorage<boolean>('dark-mode', false);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Filter & Sort State
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<Category | 'All'>('All');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [sortOption, setSortOption] = useState<SortOption>('dateNewest');

  // Modal State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState<Prompt | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isStatsOpen, setIsStatsOpen] = useState(false);

  // Form State
  const defaultFormState = {
    title: '', content: '', description: '', category: 'Custom' as Category, tags: '', favorite: false
  };
  const [formData, setFormData] = useState(defaultFormState);

  // Toast notifications
  const { showToast, ToastContainer } = useToast();

  // --- Effects ---
  // Initialize prompts from localStorage
  useEffect(() => {
    if (!isLoadingStorage) {
      dispatch({ type: 'SET_PROMPTS', payload: prompts });
    }
  }, [prompts, isLoadingStorage]);

  // Apply dark mode
  useEffect(() => {
    if (typeof document !== 'undefined') {
      if (isDarkMode) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    }
  }, [isDarkMode]);

  // Debounced search
  useEffect(() => {
    const debounced = debounce(() => setDebouncedSearchQuery(searchQuery), 300);
    debounced();
  }, [searchQuery]);

  // --- Derived Data with useMemo for Performance ---
  const allTags = useMemo(() => {
    const tags = new Set<string>();
    state.prompts.forEach(p => p.tags.forEach(t => tags.add(t.toLowerCase())));
    return Array.from(tags).sort();
  }, [state.prompts]);

  const filteredAndSortedPrompts = useMemo(() => {
    let result = [...state.prompts];

    // Filter
    if (debouncedSearchQuery) {
      const query = debouncedSearchQuery.toLowerCase();
      result = result.filter(p => 
        p.title.toLowerCase().includes(query) || 
        p.content.toLowerCase().includes(query) ||
        p.description.toLowerCase().includes(query) ||
        p.tags.some(t => t.toLowerCase().includes(query))
      );
    }
    if (selectedCategory !== 'All') {
      result = result.filter(p => p.category === selectedCategory);
    }
    if (selectedTag) {
      result = result.filter(p => p.tags.some(t => t.toLowerCase() === selectedTag));
    }
    if (showFavoritesOnly) {
      result = result.filter(p => p.favorite);
    }

    // Sort
    result.sort((a, b) => {
      switch (sortOption) {
        case 'dateNewest': return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        case 'dateOldest': return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'titleAZ': return a.title.localeCompare(b.title);
        case 'titleZA': return b.title.localeCompare(a.title);
        case 'usageMost': return b.usageCount - a.usageCount;
        case 'usageLeast': return a.usageCount - b.usageCount;
        default: return 0;
      }
    });

    return result;
  }, [state.prompts, debouncedSearchQuery, selectedCategory, selectedTag, showFavoritesOnly, sortOption]);

  const stats = useMemo(() => ({
    total: state.prompts.length,
    favorites: state.prompts.filter(p => p.favorite).length,
    mostUsed: Math.max(0, ...state.prompts.map(p => p.usageCount)),
    averageUsage: state.prompts.length > 0 ? Math.round(state.prompts.reduce((sum, p) => sum + p.usageCount, 0) / state.prompts.length) : 0
  }), [state.prompts]);

  // --- Actions with Error Handling ---
  const handleSavePrompt = useCallback(() => {
    try {
      if (!formData.title.trim() || !formData.content.trim()) {
        showToast('Title and Content are required.', 'error');
        return;
      }

      const tagArray = formData.tags.split(',').map(t => t.trim()).filter(Boolean);

      if (editingPrompt) {
        const updated: Prompt = {
          ...editingPrompt,
          ...formData,
          tags: tagArray,
          updatedAt: new Date().toISOString()
        };
        dispatch({ type: 'UPDATE_PROMPT', payload: updated });
        setPrompts(prev => prev.map(p => p.id === updated.id ? updated : p));
        showToast('Prompt updated successfully!', 'success');
      } else {
        const newPrompt: Prompt = {
          id: uuidv4(),
          title: formData.title,
          content: formData.content,
          description: formData.description,
          category: formData.category,
          tags: tagArray,
          favorite: formData.favorite,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          usageCount: 0,
          metadata: { version: '1.0', rating: 0 }
        };
        dispatch({ type: 'ADD_PROMPT', payload: newPrompt });
        setPrompts(prev => [newPrompt, ...prev]);
        showToast('Prompt created successfully!', 'success');
      }
      closeForm();
    } catch (error) {
      showToast(getErrorMessage(error), 'error');
    }
  }, [formData, editingPrompt, setPrompts, showToast]);

  const handleDeletePrompt = useCallback((id: string) => {
    if (confirm('Are you sure you want to delete this prompt? This action cannot be undone.')) {
      try {
        dispatch({ type: 'DELETE_PROMPT', payload: id });
        setPrompts(prev => prev.filter(p => p.id !== id));
        showToast('Prompt deleted successfully!', 'success');
      } catch (error) {
        showToast(getErrorMessage(error), 'error');
      }
    }
  }, [setPrompts, showToast]);

  const handleToggleFavorite = useCallback((id: string) => {
    dispatch({ type: 'TOGGLE_FAVORITE', payload: id });
    setPrompts(prev => prev.map(p => p.id === id ? { ...p, favorite: !p.favorite } : p));
  }, [setPrompts]);

  const handleIncrementUsage = useCallback((id: string) => {
    dispatch({ type: 'INCREMENT_USAGE', payload: id });
    setPrompts(prev => prev.map(p => 
      p.id === id 
        ? { ...p, usageCount: p.usageCount + 1, metadata: { ...p.metadata, lastUsed: new Date().toISOString() } }
        : p
    ));
  }, [setPrompts]);

  const handleCopyContent = useCallback(async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      handleIncrementUsage(id);
      showToast('Copied to clipboard!', 'success');
    } catch (error) {
      showToast('Failed to copy to clipboard', 'error');
    }
  }, [handleIncrementUsage, showToast]);

  const openCreateForm = useCallback(() => {
    setEditingPrompt(null);
    setFormData(defaultFormState);
    setIsFormOpen(true);
  }, []);

  const openEditForm = useCallback((prompt: Prompt) => {
    setEditingPrompt(prompt);
    setFormData({
      title: prompt.title,
      content: prompt.content,
      description: prompt.description,
      category: prompt.category,
      tags: prompt.tags.join(', '),
      favorite: prompt.favorite
    });
    setIsFormOpen(true);
  }, []);

  const closeForm = useCallback(() => {
    setIsFormOpen(false);
    setEditingPrompt(null);
    setFormData(defaultFormState);
  }, []);

  // --- Export/Import Actions ---
  const handleExport = useCallback((formatType: ExportFormat) => {
    try {
      const dataToExport = showFavoritesOnly ? filteredAndSortedPrompts : state.prompts;
      const filename = `prompts_export_${format(new Date(), 'yyyy-MM-dd_HH-mm-ss')}`;

      if (formatType === 'json') {
        const blob = new Blob([JSON.stringify(dataToExport, null, 2)], { type: 'application/json' });
        saveAs(blob, `${filename}.json`);
      } else if (formatType === 'csv') {
        const headers = ['id', 'title', 'content', 'category', 'tags', 'usageCount', 'createdAt', 'updatedAt'];
        const csvContent = [
          headers.join(','),
          ...dataToExport.map(p => [
            p.id,
            `"${p.title.replace(/"/g, '""')}"`,
            `"${p.content.replace(/"/g, '""').replace(/\n/g, '\\n')}"`,
            p.category,
            `"${p.tags.join(';')}"`,
            p.usageCount,
            p.createdAt,
            p.updatedAt
          ].join(','))
        ].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
        saveAs(blob, `${filename}.csv`);
      } else if (formatType === 'md') {
        const mdContent = dataToExport.map(p => (
          `## ${p.title}
**Category:** ${p.category} | **Tags:** ${p.tags.join(', ')} | **Usage:** ${p.usageCount}
> ${p.description}

**Created:** ${format(parseISO(p.createdAt), 'MMM dd, yyyy')} | **Updated:** ${format(parseISO(p.updatedAt), 'MMM dd, yyyy')}

\`\`\`
${p.content}
\`\`\`
---
`
        )).join('\n');
        const blob = new Blob([mdContent], { type: 'text/markdown;charset=utf-8' });
        saveAs(blob, `${filename}.md`);
      }
      
      showToast(`Exported as ${formatType.toUpperCase()} successfully!`, 'success');
    } catch (error) {
      showToast(`Export failed: ${getErrorMessage(error)}`, 'error');
    }
  }, [showFavoritesOnly, filteredAndSortedPrompts, state.prompts, showToast]);

  const handleImport = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const imported = JSON.parse(e.target?.result as string);
        if (!Array.isArray(imported)) throw new Error('Invalid format: Expected an array');
        
        // Validate and merge prompts
        let newCount = 0;
        let updatedCount = 0;
        
        const validPrompts: Prompt[] = [];
        imported.forEach((p: any) => {
          if (p.id && p.title && p.content) {
            // Ensure all required fields are present
            const validPrompt: Prompt = {
              ...p,
              createdAt: p.createdAt || new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              usageCount: p.usageCount || 0,
              metadata: p.metadata || {}
            };
            validPrompts.push(validPrompt);
          }
        });

        if (validPrompts.length === 0) {
          throw new Error('No valid prompts found in the file');
        }

        setPrompts(currentPrompts => {
          const promptMap = new Map(currentPrompts.map(p => [p.id, p]));
          
          validPrompts.forEach((p: Prompt) => {
            if (promptMap.has(p.id)) updatedCount++;
            else newCount++;
            promptMap.set(p.id, p);
          });
          
          return Array.from(promptMap.values());
        });

        showToast(`Import successful! Added: ${newCount}, Updated: ${updatedCount}`, 'success');
        setIsImportOpen(false);
        
      } catch (error) {
        showToast(`Import failed: ${getErrorMessage(error)}`, 'error');
      }
      // Reset input
      event.target.value = '';
    };
    reader.readAsText(file);
  }, [setPrompts, showToast]);

  // --- Render Methods ---
  const renderPromptCard = useCallback((prompt: Prompt) => (
    <div key={prompt.id} className="group flex flex-col bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm hover:shadow-md transition-all duration-200 overflow-hidden">
      <div className="p-5 flex-1 flex flex-col">
        <div className="flex justify-between items-start mb-3">
          <div className="flex flex-wrap gap-2 items-center">
            <span className={cn(
              "text-xs font-medium px-2.5 py-0.5 rounded-full",
              prompt.category === 'System' && "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
              prompt.category === 'Few-Shot' && "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200",
              prompt.category === 'Chain-of-Thought' && "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200",
              prompt.category === 'Custom' && "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200",
            )}>
              {prompt.category}
            </span>
            {prompt.favorite && <Star className="h-4 w-4 text-yellow-500 fill-yellow-500" />}
          </div>
          <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity">
             <button 
               onClick={() => openEditForm(prompt)} 
               className="p-1.5 text-slate-400 hover:text-blue-500 transition-colors"
               aria-label={`Edit ${prompt.title}`}
             >
               <Edit className="h-4 w-4" />
             </button>
             <button 
               onClick={() => handleDeletePrompt(prompt.id)} 
               className="p-1.5 text-slate-400 hover:text-red-500 transition-colors"
               aria-label={`Delete ${prompt.title}`}
             >
               <Trash2 className="h-4 w-4" />
             </button>
          </div>
        </div>
        
        <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-lg mb-1 line-clamp-1" title={prompt.title}>{prompt.title}</h3>
        {prompt.description && <p className="text-sm text-slate-500 dark:text-slate-400 mb-4 line-clamp-2" title={prompt.description}>{prompt.description}</p>}
        
        <div className="relative mt-auto mb-4 bg-slate-50 dark:bg-slate-900 rounded-lg p-3 border border-slate-100 dark:border-slate-700 group-hover:border-slate-300 dark:group-hover:border-slate-600 transition-colors">
           <p className="text-sm font-mono text-slate-700 dark:text-slate-300 line-clamp-3">{prompt.content}</p>
           <div className="absolute bottom-2 right-2">
             <CopyButton text={prompt.content} onCopy={() => handleIncrementUsage(prompt.id)} />
           </div>
        </div>

        <div className="flex items-center justify-between mt-2">
          <div className="flex flex-wrap gap-1">
            {prompt.tags.slice(0, 3).map(tag => (
              <span key={tag} className="text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-700/50 px-1.5 py-0.5 rounded">#{tag}</span>
            ))}
            {prompt.tags.length > 3 && <span className="text-xs text-slate-400">+{prompt.tags.length - 3}</span>}
          </div>
          <span className="text-xs text-slate-400" title={`Used ${prompt.usageCount} times`}>
             Used {prompt.usageCount}x
          </span>
        </div>
      </div>
      <div className="bg-slate-50 dark:bg-slate-800/50 px-5 py-3 border-t border-slate-100 dark:border-slate-700 flex justify-between items-center">
        <span className="text-xs text-slate-400">{formatDistanceToNow(parseISO(prompt.createdAt))} ago</span>
        <button 
          onClick={() => handleToggleFavorite(prompt.id)}
          className={cn("text-sm flex items-center gap-1 transition-colors", prompt.favorite ? "text-yellow-600 dark:text-yellow-500" : "text-slate-500 hover:text-slate-700 dark:hover:text-slate-300")}
          aria-label={prompt.favorite ? 'Remove from favorites' : 'Add to favorites'}
        >
           <Star className={cn("h-4 w-4", prompt.favorite && "fill-current")} />
           {prompt.favorite ? 'Favorited' : 'Favorite'}
        </button>
      </div>
    </div>
  ), [openEditForm, handleDeletePrompt, handleToggleFavorite, handleIncrementUsage]);

  const renderPromptListItem = useCallback((prompt: Prompt) => (
    <div key={prompt.id} className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
       <div className="flex-1 min-w-0">
         <div className="flex items-center gap-2 mb-1">
           <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">{prompt.title}</h3>
           {prompt.favorite && <Star className="h-3.5 w-3.5 text-yellow-500 fill-yellow-500 flex-shrink-0" />}
           <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">{prompt.category}</span>
         </div>
         <p className="text-sm text-slate-500 dark:text-slate-400 truncate">{prompt.description || prompt.content.substring(0, 100)}</p>
       </div>
       
       <div className="flex items-center gap-3 shrink-0">
          <div className="hidden md:flex gap-1 flex-wrap max-w-[150px] justify-end">
             {prompt.tags.slice(0, 2).map(t => <span key={t} className="text-xs bg-slate-100 dark:bg-slate-700 px-1.5 rounded text-slate-500 dark:text-slate-400">#{t}</span>)}
          </div>
          <div className="text-xs text-slate-400 w-20 text-right hidden sm:block">{prompt.usageCount} uses</div>
          <div className="flex items-center border-l border-slate-200 dark:border-slate-700 pl-3 gap-1">
             <CopyButton text={prompt.content} onCopy={() => handleIncrementUsage(prompt.id)} className="hover:bg-slate-200 dark:hover:bg-slate-600" />
             <button 
               onClick={() => openEditForm(prompt)} 
               className="p-1.5 text-slate-400 hover:text-blue-500 rounded hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors"
               aria-label={`Edit ${prompt.title}`}
             >
               <Edit className="h-4 w-4" />
             </button>
             <button 
               onClick={() => handleDeletePrompt(prompt.id)} 
               className="p-1.5 text-slate-400 hover:text-red-500 rounded hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors"
               aria-label={`Delete ${prompt.title}`}
             >
               <Trash2 className="h-4 w-4" />
             </button>
          </div>
       </div>
    </div>
  ), [openEditForm, handleDeletePrompt, handleIncrementUsage]);

  // --- Main UI Structure ---
  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors duration-300">
        <Head>
          <title>Prompt Manager Pro</title>
          <meta name="description" content="Manage your AI prompts efficiently with advanced features." />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
        </Head>

        {/* Toast Notifications */}
        <ToastContainer />

        {/* Header */}
        <header className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 h-16 flex items-center px-4 lg:px-6 gap-4 shadow-sm">
          <div className="flex items-center gap-2 md:w-64">
             <button 
               onClick={() => setSidebarOpen(!sidebarOpen)} 
               className="lg:hidden p-2 -ml-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
               aria-label="Toggle sidebar"
             >
               <MoreVertical className="h-5 w-5 rotate-90" />
             </button>
             <div className="h-8 w-8 bg-indigo-600 rounded-lg flex items-center justify-center">
               <span className="text-white font-bold text-lg">P</span>
             </div>
             <h1 className="font-bold text-xl text-slate-900 dark:text-white hidden md:block">PromptPro</h1>
          </div>

          <div className="flex-1 max-w-2xl">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input 
                type="text"
                placeholder="Search prompts..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-slate-100 dark:bg-slate-800 border-none rounded-lg focus:ring-2 focus:ring-indigo-500 dark:text-white placeholder-slate-400 transition-all"
                aria-label="Search prompts"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <div className="hidden sm:flex bg-slate-100 dark:bg-slate-800 rounded-lg p-1">
              <button 
                onClick={() => setViewMode('grid')} 
                className={cn("p-1.5 rounded-md transition-all", viewMode === 'grid' ? "bg-white dark:bg-slate-700 shadow-sm text-indigo-600 dark:text-indigo-400" : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300")}
                aria-label="Grid view"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button 
                onClick={() => setViewMode('list')} 
                className={cn("p-1.5 rounded-md transition-all", viewMode === 'list' ? "bg-white dark:bg-slate-700 shadow-sm text-indigo-600 dark:text-indigo-400" : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-300")}
                aria-label="List view"
              >
                <List className="h-4 w-4" />
              </button>
            </div>
            
            <button 
              onClick={() => setIsStatsOpen(true)} 
              className="p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
              aria-label="View statistics"
            >
              <BarChart3 className="h-5 w-5" />
            </button>
            
            <button 
              onClick={() => setIsDarkMode(!isDarkMode)} 
              className="p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
              aria-label="Toggle dark mode"
            >
              {isDarkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            <button 
              onClick={openCreateForm} 
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-lg flex items-center gap-2 font-medium transition-colors shadow-sm active:scale-95"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">New Prompt</span>
            </button>
          </div>
        </header>

        <div className="flex h-[calc(100vh-4rem)] overflow-hidden">
          {/* Sidebar */}
          <aside className={cn(
            "absolute lg:static z-20 h-full w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-all duration-300 ease-in-out",
            sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0 lg:w-64",
            !sidebarOpen && "lg:w-0 lg:border-r-0 lg:overflow-hidden"
          )}>
            <div className="flex-1 overflow-y-auto py-6 px-4 flex flex-col gap-6">
               
               {/* Filters Group */}
               <div>
                 <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Smart Filters</h3>
                 <div className="space-y-1">
                   <FilterButton 
                     label="All Prompts" 
                     isActive={selectedCategory === 'All' && !showFavoritesOnly} 
                     onClick={() => { setSelectedCategory('All'); setShowFavoritesOnly(false); setSelectedTag(null); }}
                     icon={<LayoutGrid className="h-4 w-4" />}
                     count={state.prompts.length}
                   />
                   <FilterButton 
                     label="Favorites" 
                     isActive={showFavoritesOnly} 
                     onClick={() => setShowFavoritesOnly(!showFavoritesOnly)}
                     icon={<Star className="h-4 w-4" />}
                     count={stats.favorites}
                   />
                 </div>
               </div>

               {/* Categories */}
               <div>
                 <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Categories</h3>
                 <div className="space-y-1">
                   {CATEGORIES.map(cat => (
                     <FilterButton
                       key={cat}
                       label={cat}
                       isActive={selectedCategory === cat}
                       onClick={() => { setSelectedCategory(cat); setShowFavoritesOnly(false); }}
                       count={state.prompts.filter(p => p.category === cat).length}
                     />
                   ))}
                 </div>
               </div>

               {/* Tags */}
               {allTags.length > 0 && (
                 <div className="flex-1">
                   <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 flex items-center justify-between">
                     <span>Popular Tags</span>
                     {selectedTag && <button onClick={() => setSelectedTag(null)} className="text-[10px] text-indigo-500 hover:underline">Clear</button>}
                   </h3>
                   <div className="flex flex-wrap gap-2">
                     {allTags.map(tag => (
                        <button
                          key={tag}
                          onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
                          className={cn(
                            "text-xs px-2.5 py-1 rounded-md border transition-colors",
                            selectedTag === tag 
                              ? "bg-indigo-50 border-indigo-200 text-indigo-700 dark:bg-indigo-900/30 dark:border-indigo-800 dark:text-indigo-300"
                              : "bg-white border-slate-200 text-slate-600 hover:border-slate-300 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:border-slate-600"
                          )}
                          aria-label={`Filter by ${tag}`}
                        >
                          #{tag}
                        </button>
                     ))}
                   </div>
                 </div>
               )}
            </div>

            {/* Sidebar Footer (Import/Export) */}
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
               <div className="grid grid-cols-2 gap-2">
                 <button onClick={() => setIsImportOpen(true)} className="flex items-center justify-center gap-2 text-sm p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg transition-colors">
                   <Upload className="h-4 w-4" /> Import
                 </button>
                 <div className="relative group">
                   <button className="w-full flex items-center justify-center gap-2 text-sm p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg transition-colors">
                     <Download className="h-4 w-4" /> Export
                   </button>
                   {/* Dropup for export options */}
                   <div className="absolute bottom-full left-0 w-full mb-2 hidden group-hover:block hover:block bg-white dark:bg-slate-800 rounded-lg shadow-xl border border-slate-200 dark:border-slate-700 py-1 z-50">
                     <button onClick={() => handleExport('json')} className="w-full text-left px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2 dark:text-slate-200"><FileJson className="h-4 w-4 opacity-70"/> JSON</button>
                     <button onClick={() => handleExport('csv')} className="w-full text-left px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2 dark:text-slate-200"><FileType className="h-4 w-4 opacity-70"/> CSV</button>
                     <button onClick={() => handleExport('md')} className="w-full text-left px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2 dark:text-slate-200"><FileText className="h-4 w-4 opacity-70"/> Markdown</button>
                   </div>
                 </div>
               </div>
            </div>
          </aside>

          {/* Main Content */}
          <main className="flex-1 overflow-y-auto relative z-10" onClick={() => window.innerWidth < 1024 && sidebarOpen && setSidebarOpen(false)}>
             <div className="max-w-7xl mx-auto p-4 lg:p-8">
                
                {/* Content Header / Controls */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
                  <div>
                    <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                      {selectedCategory === 'All' ? (showFavoritesOnly ? 'Favorite Prompts' : 'All Prompts') : `${selectedCategory} Prompts`}
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                      Showing {filteredAndSortedPrompts.length} of {state.prompts.length} prompts
                      {selectedTag && <span> tagged with <strong>#{selectedTag}</strong></span>}
                    </p>
                  </div>
                  
                  <div className="flex items-center gap-2 self-end">
                     <span className="text-sm text-slate-500 dark:text-slate-400 mr-2 hidden sm:block">Sort by:</span>
                     <select 
                       value={sortOption} 
                       onChange={(e) => setSortOption(e.target.value as SortOption)}
                       className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm rounded-lg p-2 focus:ring-2 focus:ring-indigo-500"
                       aria-label="Sort options"
                     >
                       <option value="dateNewest">Newest First</option>
                       <option value="dateOldest">Oldest First</option>
                       <option value="titleAZ">Title (A-Z)</option>
                       <option value="titleZA">Title (Z-A)</option>
                       <option value="usageMost">Most Used</option>
                       <option value="usageLeast">Least Used</option>
                     </select>
                  </div>
                </div>

                {/* Prompts Grid/List */}
                {state.isLoading ? (
                  <div className="flex items-center justify-center py-20">
                    <LoadingSpinner size="lg" />
                  </div>
                ) : filteredAndSortedPrompts.length === 0 ? (
                  <div className="text-center py-20 bg-white dark:bg-slate-800/50 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700">
                     <div className="mx-auto w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mb-4">
                       <Search className="h-8 w-8 text-slate-400" />
                     </div>
                     <h3 className="text-lg font-medium text-slate-900 dark:text-white mb-1">No prompts found</h3>
                     <p className="text-slate-500 dark:text-slate-400 mb-6">Try adjusting your filters or search query.</p>
                     <button 
                       onClick={() => { setSearchQuery(''); setSelectedCategory('All'); setSelectedTag(null); setShowFavoritesOnly(false); }} 
                       className="text-indigo-600 dark:text-indigo-400 hover:underline"
                     >
                       Clear all filters
                     </button>
                  </div>
                ) : (
                  <div className={cn(
                    viewMode === 'grid' && "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 lg:gap-6",
                    viewMode === 'list' && "flex flex-col bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden"
                  )}>
                     {filteredAndSortedPrompts.map(prompt => (
                       viewMode === 'grid' ? renderPromptCard(prompt) : renderPromptListItem(prompt)
                     ))}
                  </div>
                )}
             </div>
          </main>
        </div>

        {/* --- Modals --- */}

        {/* Create/Edit Modal */}
        <Modal 
          isOpen={isFormOpen} 
          onClose={closeForm}
          title={editingPrompt ? 'Edit Prompt' : 'Create New Prompt'}
        >
          <div className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Title <span className="text-red-500">*</span>
              </label>
              <input 
                type="text" 
                value={formData.title} 
                onChange={e => setFormData({...formData, title: e.target.value})}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:text-white"
                placeholder="e.g., Professional Translator"
                required
                aria-required="true"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Category</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {CATEGORIES.map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFormData({...formData, category: cat})}
                    className={cn(
                      "py-2 px-3 text-sm rounded-lg border transition-all",
                      formData.category === cat 
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:border-indigo-500 dark:text-indigo-300" 
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                    )}
                    aria-pressed={formData.category === cat}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Prompt Content <span className="text-red-500">*</span>
              </label>
              <textarea 
                value={formData.content} 
                onChange={e => setFormData({...formData, content: e.target.value})}
                rows={6}
                className="w-full p-3 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-indigo-500 font-mono text-sm dark:text-white"
                placeholder="Enter the full prompt text here..."
                required
                aria-required="true"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Description (Optional)</label>
              <input 
                type="text" 
                value={formData.description} 
                onChange={e => setFormData({...formData, description: e.target.value})}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:text-white"
                placeholder="Briefly describe what this prompt does"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tags <span className="text-slate-400 font-normal">(comma separated)</span>
                </label>
                <div className="relative">
                   <Tag className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                   <input 
                     type="text" 
                     value={formData.tags} 
                     onChange={e => setFormData({...formData, tags: e.target.value})}
                     className="w-full pl-10 p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-indigo-500 dark:text-white"
                     placeholder="coding, writing, seo..."
                   />
                </div>
              </div>
              <div className="flex items-center pt-6">
                 <label className="flex items-center gap-3 cursor-pointer group">
                   <div className={cn(
                     "w-6 h-6 rounded-md border-2 flex items-center justify-center transition-colors",
                     formData.favorite ? "bg-indigo-600 border-indigo-600" : "border-slate-300 dark:border-slate-600 group-hover:border-indigo-500"
                   )}>
                      <input type="checkbox" className="hidden" checked={formData.favorite} onChange={e => setFormData({...formData, favorite: e.target.checked})} />
                      {formData.favorite && <Check className="h-4 w-4 text-white" />}
                   </div>
                   <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Mark as Favorite</span>
                 </label>
              </div>
            </div>

            <div className="pt-4 flex justify-end gap-3 border-t border-slate-100 dark:border-slate-800 mt-6">
              <button onClick={closeForm} className="px-4 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors">Cancel</button>
              <button onClick={handleSavePrompt} className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium transition-colors">
                {editingPrompt ? 'Update Prompt' : 'Create Prompt'}
              </button>
            </div>
          </div>
        </Modal>

        {/* Import Modal */}
        <Modal
          isOpen={isImportOpen}
          onClose={() => setIsImportOpen(false)}
          title="Import Prompts"
        >
           <div className="text-center p-8 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800/50">
             <Upload className="h-12 w-12 mx-auto text-slate-400 mb-4" />
             <h3 className="text-lg font-medium text-slate-900 dark:text-white mb-2">Upload JSON File</h3>
             <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 max-w-md mx-auto">
               Select a previously exported JSON file to merge with your current library. Existing prompts with the same ID will be updated.
             </p>
             <label className="inline-block">
               <span className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 rounded-lg font-medium cursor-pointer transition-colors">
                  Browse Files
               </span>
               <input type="file" accept=".json" onChange={handleImport} className="hidden" />
             </label>
           </div>
        </Modal>

        {/* Statistics Modal */}
        <Modal
          isOpen={isStatsOpen}
          onClose={() => setIsStatsOpen(false)}
          title="Prompt Statistics"
        >
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-4 text-center">
              <div className="text-2xl font-bold text-slate-900 dark:text-white">{stats.total}</div>
              <div className="text-sm text-slate-500 dark:text-slate-400">Total Prompts</div>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-4 text-center">
              <div className="text-2xl font-bold text-slate-900 dark:text-white">{stats.favorites}</div>
              <div className="text-sm text-slate-500 dark:text-slate-400">Favorites</div>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-4 text-center">
              <div className="text-2xl font-bold text-slate-900 dark:text-white">{stats.mostUsed}</div>
              <div className="text-sm text-slate-500 dark:text-slate-400">Most Used</div>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-4 text-center">
              <div className="text-2xl font-bold text-slate-900 dark:text-white">{stats.averageUsage}</div>
              <div className="text-sm text-slate-500 dark:text-slate-400">Avg Usage</div>
            </div>
          </div>
        </Modal>

      </div>
    </ErrorBoundary>
  );
}

// Helper Sub-components
const FilterButton = ({ 
  label, 
  count, 
  isActive, 
  onClick, 
  icon 
}: { 
  label: string; 
  count?: number; 
  isActive: boolean; 
  onClick: () => void; 
  icon?: React.ReactNode;
}) => (
  <button
    onClick={onClick}
    className={cn(
      "w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors",
      isActive 
        ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-900/20 dark:text-indigo-300 font-medium" 
        : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50"
    )}
    aria-pressed={isActive}
  >
    <div className="flex items-center gap-2">
      {icon}
      <span>{label}</span>
    </div>
    {count !== undefined && <span className="text-xs opacity-70 bg-black/5 dark:bg-white/10 px-1.5 py-0.5 rounded-full">{count}</span>}
  </button>
);

const CopyButton = ({ text, onCopy, className }: { text: string; onCopy?: () => void; className?: string }) => {
  const [copied, setCopied] = useState(false);
  const handleCopy = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text);
    setCopied(true);
    if (onCopy) onCopy();
    setTimeout(() => setCopied(false), 2000);
  }, [text, onCopy]);

  return (
    <button 
      onClick={handleCopy} 
      className={cn("p-1.5 text-slate-400 hover:text-indigo-500 transition-colors rounded", className)} 
      title="Copy to clipboard"
      aria-label="Copy to clipboard"
    >
      {copied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
    </button>
  );
};