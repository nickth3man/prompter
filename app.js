/**
 * Prompt Management Dashboard
 * A fully functional, client-side prompt management application
 * 
 * Architecture:
 * - PromptStore: Centralized data store with localStorage persistence
 * - EventBus: Observer pattern for reactive UI updates
 * - ExportManager: Handles export to JSON, CSV, Markdown
 * - UIManager: Orchestrates all UI interactions
 */

'use strict';

/* ==========================================================================
   Utility Functions
   ========================================================================== */

/**
 * Generate a UUID v4
 * @returns {string} UUID string
 */
function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

/**
 * Sanitize user input to prevent XSS
 * @param {string} str - Input string
 * @returns {string} Sanitized string
 */
function sanitizeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

/**
 * Debounce function to limit execution frequency
 * @param {Function} func - Function to debounce
 * @param {number} wait - Wait time in milliseconds
 * @returns {Function} Debounced function
 */
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

/**
 * Format date to readable string
 * @param {string|Date} date - Date to format
 * @returns {string} Formatted date string
 */
function formatDate(date) {
  const d = new Date(date);
  const now = new Date();
  const diffTime = Math.abs(now - d);
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  
  return d.toLocaleDateString('en-US', { 
    year: 'numeric', 
    month: 'short', 
    day: 'numeric' 
  });
}

/**
 * Calculate storage size in KB
 * @param {string} data - String data
 * @returns {string} Size in KB
 */
function calculateSize(data) {
  const bytes = new Blob([data]).size;
  return (bytes / 1024).toFixed(2);
}

/* ==========================================================================
   Event Bus - Observer Pattern Implementation
   ========================================================================== */

class EventBus {
  constructor() {
    this.events = {};
  }

  /**
   * Subscribe to an event
   * @param {string} event - Event name
   * @param {Function} callback - Callback function
   */
  on(event, callback) {
    if (!this.events[event]) {
      this.events[event] = [];
    }
    this.events[event].push(callback);
  }

  /**
   * Unsubscribe from an event
   * @param {string} event - Event name
   * @param {Function} callback - Callback function
   */
  off(event, callback) {
    if (!this.events[event]) return;
    this.events[event] = this.events[event].filter(cb => cb !== callback);
  }

  /**
   * Emit an event
   * @param {string} event - Event name
   * @param {*} data - Event data
   */
  emit(event, data) {
    if (!this.events[event]) return;
    this.events[event].forEach(callback => callback(data));
  }
}

const eventBus = new EventBus();

/* ==========================================================================
   Prompt Store - Data Layer with localStorage Persistence
   ========================================================================== */

class PromptStore {
  constructor() {
    this.storageKey = 'promptManager_prompts';
    this.versionKey = 'promptManager_version';
    this.currentVersion = '1.0.0';
    this.prompts = [];
    this.writeLock = false;
    this.init();
  }

  /**
   * Initialize store and load data from localStorage
   */
  init() {
    try {
      this.loadFromStorage();
      this.validateData();
      eventBus.emit('store:initialized', this.prompts);
    } catch (error) {
      console.error('Failed to initialize store:', error);
      this.prompts = [];
      this.showNotification('Failed to load saved prompts', 'error');
    }
  }

  /**
   * Load prompts from localStorage
   */
  loadFromStorage() {
    const data = localStorage.getItem(this.storageKey);
    const version = localStorage.getItem(this.versionKey);
    
    if (data) {
      const parsed = JSON.parse(data);
      this.prompts = Array.isArray(parsed) ? parsed : [];
      
      // Handle version migration if needed
      if (version !== this.currentVersion) {
        this.migrateData(version, this.currentVersion);
      }
    }
  }

  /**
   * Save prompts to localStorage
   */
  saveToStorage() {
    if (this.writeLock) {
      console.warn('Write operation in progress, skipping save');
      return false;
    }

    try {
      this.writeLock = true;
      const data = JSON.stringify(this.prompts);
      localStorage.setItem(this.storageKey, data);
      localStorage.setItem(this.versionKey, this.currentVersion);
      this.writeLock = false;
      eventBus.emit('store:saved', { size: calculateSize(data) });
      return true;
    } catch (error) {
      this.writeLock = false;
      console.error('Failed to save to storage:', error);
      
      if (error.name === 'QuotaExceededError') {
        this.showNotification('Storage quota exceeded. Please delete some prompts.', 'error');
      } else {
        this.showNotification('Failed to save prompts', 'error');
      }
      return false;
    }
  }

  /**
   * Validate data integrity
   */
  validateData() {
    this.prompts = this.prompts.filter(prompt => {
      return prompt.id && prompt.title && prompt.content;
    });
  }

  /**
   * Migrate data between versions
   * @param {string} fromVersion - Source version
   * @param {string} toVersion - Target version
   */
  migrateData(fromVersion, toVersion) {
    console.log(`Migrating data from ${fromVersion} to ${toVersion}`);
    // Future migration logic can be added here
  }

  /**
   * Create a new prompt
   * @param {Object} promptData - Prompt data
   * @returns {Object} Created prompt
   */
  createPrompt(promptData) {
    const prompt = {
      id: generateUUID(),
      title: sanitizeHTML(promptData.title),
      content: promptData.content, // Keep content as-is for code
      description: sanitizeHTML(promptData.description || ''),
      category: promptData.category,
      tags: Array.isArray(promptData.tags) ? promptData.tags : [],
      favorite: promptData.favorite || false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      usageCount: 0,
      metadata: {
        author: sanitizeHTML(promptData.metadata?.author || ''),
        version: sanitizeHTML(promptData.metadata?.version || ''),
        notes: sanitizeHTML(promptData.metadata?.notes || '')
      }
    };

    this.prompts.unshift(prompt);
    
    if (this.saveToStorage()) {
      eventBus.emit('prompt:created', prompt);
      this.showNotification('Prompt created successfully', 'success');
      return prompt;
    }
    
    return null;
  }

  /**
   * Get all prompts
   * @returns {Array} All prompts
   */
  getAllPrompts() {
    return [...this.prompts];
  }

  /**
   * Get prompt by ID
   * @param {string} id - Prompt ID
   * @returns {Object|null} Prompt or null
   */
  getPromptById(id) {
    return this.prompts.find(p => p.id === id) || null;
  }

  /**
   * Update a prompt
   * @param {string} id - Prompt ID
   * @param {Object} updates - Updated data
   * @returns {Object|null} Updated prompt
   */
  updatePrompt(id, updates) {
    const index = this.prompts.findIndex(p => p.id === id);
    
    if (index === -1) {
      this.showNotification('Prompt not found', 'error');
      return null;
    }

    const prompt = this.prompts[index];
    
    // Update fields
    Object.keys(updates).forEach(key => {
      if (key === 'title' || key === 'description') {
        prompt[key] = sanitizeHTML(updates[key]);
      } else if (key === 'metadata') {
        prompt.metadata = {
          author: sanitizeHTML(updates.metadata?.author || ''),
          version: sanitizeHTML(updates.metadata?.version || ''),
          notes: sanitizeHTML(updates.metadata?.notes || '')
        };
      } else {
        prompt[key] = updates[key];
      }
    });

    prompt.updatedAt = new Date().toISOString();
    
    if (this.saveToStorage()) {
      eventBus.emit('prompt:updated', prompt);
      this.showNotification('Prompt updated successfully', 'success');
      return prompt;
    }
    
    return null;
  }

  /**
   * Delete a prompt
   * @param {string} id - Prompt ID
   * @returns {boolean} Success status
   */
  deletePrompt(id) {
    const index = this.prompts.findIndex(p => p.id === id);
    
    if (index === -1) {
      this.showNotification('Prompt not found', 'error');
      return false;
    }

    const prompt = this.prompts[index];
    this.prompts.splice(index, 1);
    
    if (this.saveToStorage()) {
      eventBus.emit('prompt:deleted', { id, prompt });
      this.showNotification('Prompt deleted successfully', 'success');
      return true;
    }
    
    return false;
  }

  /**
   * Delete multiple prompts
   * @param {Array<string>} ids - Array of prompt IDs
   * @returns {boolean} Success status
   */
  deleteMultiplePrompts(ids) {
    const initialCount = this.prompts.length;
    this.prompts = this.prompts.filter(p => !ids.includes(p.id));
    const deletedCount = initialCount - this.prompts.length;
    
    if (this.saveToStorage()) {
      eventBus.emit('prompts:deleted', { ids, count: deletedCount });
      this.showNotification(`${deletedCount} prompt(s) deleted successfully`, 'success');
      return true;
    }
    
    return false;
  }

  /**
   * Toggle favorite status
   * @param {string} id - Prompt ID
   * @returns {boolean} Success status
   */
  toggleFavorite(id) {
    const prompt = this.prompts.find(p => p.id === id);
    
    if (!prompt) return false;
    
    prompt.favorite = !prompt.favorite;
    prompt.updatedAt = new Date().toISOString();
    
    if (this.saveToStorage()) {
      eventBus.emit('prompt:updated', prompt);
      return true;
    }
    
    return false;
  }

  /**
   * Increment usage count
   * @param {string} id - Prompt ID
   */
  incrementUsage(id) {
    const prompt = this.prompts.find(p => p.id === id);
    
    if (prompt) {
      prompt.usageCount = (prompt.usageCount || 0) + 1;
      this.saveToStorage();
    }
  }

  /**
   * Import prompts from array
   * @param {Array} prompts - Prompts to import
   * @param {string} strategy - Conflict resolution strategy
   * @returns {Object} Import results
   */
  importPrompts(prompts, strategy = 'skip') {
    let imported = 0;
    let skipped = 0;
    let overwritten = 0;

    prompts.forEach(prompt => {
      const existing = this.prompts.find(p => p.id === prompt.id);
      
      if (existing) {
        if (strategy === 'overwrite') {
          const index = this.prompts.indexOf(existing);
          this.prompts[index] = { ...prompt, updatedAt: new Date().toISOString() };
          overwritten++;
        } else if (strategy === 'create') {
          const newPrompt = { ...prompt, id: generateUUID() };
          this.prompts.unshift(newPrompt);
          imported++;
        } else {
          skipped++;
        }
      } else {
        this.prompts.unshift(prompt);
        imported++;
      }
    });

    if (this.saveToStorage()) {
      eventBus.emit('prompts:imported', { imported, skipped, overwritten });
      this.showNotification(
        `Import complete: ${imported} imported, ${skipped} skipped, ${overwritten} overwritten`,
        'success'
      );
      return { imported, skipped, overwritten };
    }
    
    return null;
  }

  /**
   * Clear all prompts
   */
  clearAll() {
    this.prompts = [];
    this.saveToStorage();
    eventBus.emit('store:cleared', {});
    this.showNotification('All prompts cleared', 'success');
  }

  /**
   * Show notification (delegated to UI)
   * @param {string} message - Notification message
   * @param {string} type - Notification type
   */
  showNotification(message, type) {
    eventBus.emit('notification:show', { message, type });
  }
}

/* ==========================================================================
   Export Manager - Handle different export formats
   ========================================================================== */

class ExportManager {
  /**
   * Export prompts to JSON
   * @param {Array} prompts - Prompts to export
   * @returns {string} JSON string
   */
  static toJSON(prompts) {
    const exportData = {
      version: '1.0.0',
      exportDate: new Date().toISOString(),
      count: prompts.length,
      prompts: prompts
    };
    
    return JSON.stringify(exportData, null, 2);
  }

  /**
   * Export prompts to CSV
   * @param {Array} prompts - Prompts to export
   * @returns {string} CSV string
   */
  static toCSV(prompts) {
    const headers = [
      'ID',
      'Title',
      'Content',
      'Description',
      'Category',
      'Tags',
      'Favorite',
      'Created',
      'Updated',
      'Usage Count',
      'Author',
      'Version',
      'Notes'
    ];

    const rows = prompts.map(p => [
      p.id,
      this.escapeCSV(p.title),
      this.escapeCSV(p.content),
      this.escapeCSV(p.description),
      p.category,
      p.tags.join('; '),
      p.favorite ? 'Yes' : 'No',
      p.createdAt,
      p.updatedAt,
      p.usageCount,
      this.escapeCSV(p.metadata?.author || ''),
      this.escapeCSV(p.metadata?.version || ''),
      this.escapeCSV(p.metadata?.notes || '')
    ]);

    return [headers, ...rows]
      .map(row => row.join(','))
      .join('\n');
  }

  /**
   * Escape CSV field
   * @param {string} field - Field to escape
   * @returns {string} Escaped field
   */
  static escapeCSV(field) {
    if (field == null) return '';
    const str = String(field);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  /**
   * Export prompts to Markdown
   * @param {Array} prompts - Prompts to export
   * @returns {string} Markdown string
   */
  static toMarkdown(prompts) {
    let md = '# Prompt Collection\n\n';
    md += `**Exported:** ${new Date().toLocaleDateString()}\n`;
    md += `**Total Prompts:** ${prompts.length}\n\n`;
    md += '---\n\n';

    prompts.forEach((p, index) => {
      md += `## ${index + 1}. ${p.title}\n\n`;
      
      if (p.description) {
        md += `**Description:** ${p.description}\n\n`;
      }
      
      md += `**Category:** ${p.category}`;
      if (p.favorite) md += ' ⭐';
      md += '\n\n';
      
      if (p.tags.length > 0) {
        md += `**Tags:** ${p.tags.map(t => `\`${t}\``).join(', ')}\n\n`;
      }
      
      md += '**Prompt:**\n\n';
      md += '```\n';
      md += p.content;
      md += '\n```\n\n';
      
      if (p.metadata?.author || p.metadata?.version) {
        md += '**Metadata:**\n';
        if (p.metadata.author) md += `- Author: ${p.metadata.author}\n`;
        if (p.metadata.version) md += `- Version: ${p.metadata.version}\n`;
        if (p.metadata.notes) md += `- Notes: ${p.metadata.notes}\n`;
        md += '\n';
      }
      
      md += `*Created: ${formatDate(p.createdAt)} | Usage: ${p.usageCount} times*\n\n`;
      md += '---\n\n';
    });

    return md;
  }

  /**
   * Download file
   * @param {string} content - File content
   * @param {string} filename - File name
   * @param {string} mimeType - MIME type
   */
  static download(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /**
   * Export prompts with specified format
   * @param {Array} prompts - Prompts to export
   * @param {string} format - Export format
   */
  static export(prompts, format) {
    const timestamp = new Date().toISOString().split('T')[0];
    let content, filename, mimeType;

    switch (format) {
      case 'json':
        content = this.toJSON(prompts);
        filename = `prompts_${timestamp}.json`;
        mimeType = 'application/json';
        break;
      
      case 'csv':
        content = this.toCSV(prompts);
        filename = `prompts_${timestamp}.csv`;
        mimeType = 'text/csv';
        break;
      
      case 'markdown':
        content = this.toMarkdown(prompts);
        filename = `prompts_${timestamp}.md`;
        mimeType = 'text/markdown';
        break;
      
      default:
        throw new Error('Invalid export format');
    }

    this.download(content, filename, mimeType);
    eventBus.emit('notification:show', {
      message: `Exported ${prompts.length} prompt(s) as ${format.toUpperCase()}`,
      type: 'success'
    });
  }
}

/* ==========================================================================
   UI Manager - Orchestrate all UI interactions
   ========================================================================== */

class UIManager {
  constructor(store) {
    this.store = store;
    this.currentView = 'card'; // card, list, table
    this.selectedPrompts = new Set();
    this.filters = {
      search: '',
      category: 'all',
      tags: new Set(),
      favorites: false,
      recent: false
    };
    this.sortBy = 'date-desc';
    this.editingPromptId = null;
    this.importData = null;
    
    this.init();
  }

  /**
   * Initialize UI and attach event listeners
   */
  init() {
    this.attachEventListeners();
    this.attachStoreListeners();
    this.loadTheme();
    this.render();
  }

  /**
   * Attach DOM event listeners
   */
  attachEventListeners() {
    // Header actions
    document.getElementById('addPromptBtn').addEventListener('click', () => this.openPromptModal());
    document.getElementById('searchInput').addEventListener('input', debounce((e) => {
      this.filters.search = e.target.value;
      this.render();
    }, 300));
    document.getElementById('viewToggle').addEventListener('click', () => this.toggleView());
    document.getElementById('themeToggle').addEventListener('click', () => this.toggleTheme());

    // Sidebar filters
    document.getElementById('categoryFilters').addEventListener('click', (e) => {
      if (e.target.classList.contains('filter-btn') || e.target.closest('.filter-btn')) {
        const btn = e.target.classList.contains('filter-btn') ? e.target : e.target.closest('.filter-btn');
        this.setCategory(btn.dataset.category);
      }
    });

    document.getElementById('favoritesFilter').addEventListener('click', () => {
      this.filters.favorites = !this.filters.favorites;
      this.filters.recent = false;
      this.render();
    });

    document.getElementById('recentFilter').addEventListener('click', () => {
      this.filters.recent = !this.filters.recent;
      this.filters.favorites = false;
      this.render();
    });

    document.getElementById('sortSelect').addEventListener('change', (e) => {
      this.sortBy = e.target.value;
      this.render();
    });

    // Toolbar actions
    document.getElementById('clearFilters').addEventListener('click', () => this.clearFilters());
    document.getElementById('selectAllBtn').addEventListener('click', () => this.toggleSelectAll());
    document.getElementById('bulkDeleteBtn').addEventListener('click', () => this.bulkDelete());

    // Footer actions
    document.getElementById('importBtn').addEventListener('click', () => this.openImportModal());
    document.getElementById('exportBtn').addEventListener('click', () => this.openExportModal());

    // Prompt form
    document.getElementById('promptForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.savePrompt();
    });

    // Character counters
    document.getElementById('promptTitle').addEventListener('input', (e) => {
      this.updateCharCount(e.target, 100);
    });

    document.getElementById('promptDescription').addEventListener('input', (e) => {
      this.updateCharCount(e.target, 500);
    });

    // Modal close handlers
    document.querySelectorAll('.modal-close, .modal-cancel').forEach(btn => {
      btn.addEventListener('click', () => this.closeModal(btn.closest('.modal')));
    });

    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', () => this.closeModal(overlay.closest('.modal')));
    });

    // Export modal
    document.getElementById('confirmExport').addEventListener('click', () => this.confirmExport());

    // Import modal
    document.getElementById('importFile').addEventListener('change', (e) => this.handleImportFile(e));
    document.getElementById('confirmImport').addEventListener('click', () => this.confirmImport());

    // Delete modal
    document.getElementById('confirmDelete').addEventListener('click', () => this.confirmDelete());

    // Keyboard navigation
    document.addEventListener('keydown', (e) => this.handleKeyboard(e));
  }

  /**
   * Attach store event listeners
   */
  attachStoreListeners() {
    eventBus.on('store:initialized', () => this.render());
    eventBus.on('prompt:created', () => this.render());
    eventBus.on('prompt:updated', () => this.render());
    eventBus.on('prompt:deleted', () => this.render());
    eventBus.on('prompts:deleted', () => this.render());
    eventBus.on('prompts:imported', () => this.render());
    eventBus.on('store:saved', (data) => this.updateStorageInfo(data.size));
    eventBus.on('notification:show', (data) => this.showToast(data.message, data.type));
  }

  /**
   * Render the entire UI
   */
  render() {
    const prompts = this.getFilteredPrompts();
    this.renderPrompts(prompts);
    this.renderCategoryCounts();
    this.renderTagCloud();
    this.updateResultCount(prompts.length);
    this.updateTotalCount();
    this.updateStorageInfo();
    this.updateClearFiltersButton();
  }

  /**
   * Get filtered and sorted prompts
   * @returns {Array} Filtered prompts
   */
  getFilteredPrompts() {
    let prompts = this.store.getAllPrompts();

    // Apply search filter
    if (this.filters.search) {
      const search = this.filters.search.toLowerCase();
      prompts = prompts.filter(p => {
        const searchText = `${p.title} ${p.content} ${p.description} ${p.tags.join(' ')}`.toLowerCase();
        return searchText.includes(search);
      });
    }

    // Apply category filter
    if (this.filters.category !== 'all') {
      prompts = prompts.filter(p => p.category === this.filters.category);
    }

    // Apply tag filters
    if (this.filters.tags.size > 0) {
      prompts = prompts.filter(p => {
        return Array.from(this.filters.tags).some(tag => p.tags.includes(tag));
      });
    }

    // Apply favorites filter
    if (this.filters.favorites) {
      prompts = prompts.filter(p => p.favorite);
    }

    // Apply recent filter (last 7 days)
    if (this.filters.recent) {
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      prompts = prompts.filter(p => new Date(p.createdAt) >= sevenDaysAgo);
    }

    // Apply sorting
    prompts = this.sortPrompts(prompts, this.sortBy);

    return prompts;
  }

  /**
   * Sort prompts by criteria
   * @param {Array} prompts - Prompts to sort
   * @param {string} sortBy - Sort criteria
   * @returns {Array} Sorted prompts
   */
  sortPrompts(prompts, sortBy) {
    const sorted = [...prompts];

    switch (sortBy) {
      case 'date-desc':
        return sorted.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      
      case 'date-asc':
        return sorted.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      
      case 'title-asc':
        return sorted.sort((a, b) => a.title.localeCompare(b.title));
      
      case 'title-desc':
        return sorted.sort((a, b) => b.title.localeCompare(a.title));
      
      case 'usage-desc':
        return sorted.sort((a, b) => (b.usageCount || 0) - (a.usageCount || 0));
      
      case 'usage-asc':
        return sorted.sort((a, b) => (a.usageCount || 0) - (b.usageCount || 0));
      
      case 'category':
        return sorted.sort((a, b) => {
          if (a.category === b.category) {
            return new Date(b.createdAt) - new Date(a.createdAt);
          }
          return a.category.localeCompare(b.category);
        });
      
      default:
        return sorted;
    }
  }

  /**
   * Render prompts in the container
   * @param {Array} prompts - Prompts to render
   */
  renderPrompts(prompts) {
    const container = document.getElementById('promptsContainer');
    const emptyState = document.getElementById('emptyState');
    const noResults = document.getElementById('noResults');

    // Show appropriate state
    if (prompts.length === 0 && this.store.getAllPrompts().length === 0) {
      container.style.display = 'none';
      emptyState.style.display = 'block';
      noResults.style.display = 'none';
      return;
    }

    if (prompts.length === 0) {
      container.style.display = 'none';
      emptyState.style.display = 'none';
      noResults.style.display = 'block';
      return;
    }

    emptyState.style.display = 'none';
    noResults.style.display = 'none';
    container.style.display = 'grid';

    // Update container class for view mode
    container.className = `prompts-container ${this.currentView}-view`;

    // Render prompt cards
    container.innerHTML = prompts.map(prompt => this.renderPromptCard(prompt)).join('');

    // Attach event listeners to cards
    this.attachCardListeners();
  }

  /**
   * Render a single prompt card
   * @param {Object} prompt - Prompt data
   * @returns {string} HTML string
   */
  renderPromptCard(prompt) {
    const isSelected = this.selectedPrompts.has(prompt.id);
    const favoriteIcon = prompt.favorite ? '⭐' : '☆';
    
    return `
      <div class="prompt-card ${isSelected ? 'selected' : ''}" data-id="${prompt.id}">
        <div class="prompt-card-header">
          <h3 class="prompt-card-title">${sanitizeHTML(prompt.title)}</h3>
          <div class="prompt-card-actions">
            <button class="action-btn favorite-btn" data-id="${prompt.id}" title="Toggle favorite">
              ${favoriteIcon}
            </button>
            <button class="action-btn edit-btn" data-id="${prompt.id}" title="Edit">
              ✏️
            </button>
            <button class="action-btn delete-btn danger" data-id="${prompt.id}" title="Delete">
              🗑️
            </button>
          </div>
        </div>
        
        <div class="prompt-card-content">${sanitizeHTML(prompt.content.substring(0, 200))}${prompt.content.length > 200 ? '...' : ''}</div>
        
        <div class="prompt-card-meta">
          <span class="category-badge">${prompt.category}</span>
          ${prompt.tags.length > 0 ? `
            <div class="prompt-tags">
              ${prompt.tags.slice(0, 3).map(tag => `<span class="tag">${sanitizeHTML(tag)}</span>`).join('')}
              ${prompt.tags.length > 3 ? `<span class="tag">+${prompt.tags.length - 3}</span>` : ''}
            </div>
          ` : ''}
        </div>
        
        <div class="prompt-card-footer">
          <span>${formatDate(prompt.createdAt)}</span>
          <span>Used ${prompt.usageCount || 0} times</span>
        </div>
      </div>
    `;
  }

  /**
   * Attach event listeners to prompt cards
   */
  attachCardListeners() {
    // Card click for selection
    document.querySelectorAll('.prompt-card').forEach(card => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('.action-btn')) return;
        
        const id = card.dataset.id;
        if (this.selectedPrompts.has(id)) {
          this.selectedPrompts.delete(id);
          card.classList.remove('selected');
        } else {
          this.selectedPrompts.add(id);
          card.classList.add('selected');
        }
        
        this.updateBulkDeleteButton();
      });
    });

    // Favorite buttons
    document.querySelectorAll('.favorite-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.store.toggleFavorite(btn.dataset.id);
      });
    });

    // Edit buttons
    document.querySelectorAll('.edit-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openPromptModal(btn.dataset.id);
      });
    });

    // Delete buttons
    document.querySelectorAll('.delete-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openDeleteModal(btn.dataset.id);
      });
    });
  }

  /**
   * Render category counts
   */
  renderCategoryCounts() {
    const allPrompts = this.store.getAllPrompts();
    const counts = {
      all: allPrompts.length,
      system: 0,
      'few-shot': 0,
      'chain-of-thought': 0,
      custom: 0
    };

    allPrompts.forEach(p => {
      if (counts.hasOwnProperty(p.category)) {
        counts[p.category]++;
      }
    });

    document.querySelectorAll('#categoryFilters .filter-btn').forEach(btn => {
      const category = btn.dataset.category;
      const countEl = btn.querySelector('.filter-count');
      if (countEl && counts.hasOwnProperty(category)) {
        countEl.textContent = counts[category];
      }
    });
  }

  /**
   * Render tag cloud
   */
  renderTagCloud() {
    const allPrompts = this.store.getAllPrompts();
    const tagCounts = {};

    allPrompts.forEach(p => {
      p.tags.forEach(tag => {
        tagCounts[tag] = (tagCounts[tag] || 0) + 1;
      });
    });

    const sortedTags = Object.entries(tagCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20);

    const tagCloud = document.getElementById('tagCloud');
    
    if (sortedTags.length === 0) {
      tagCloud.innerHTML = '<p class="text-muted" style="font-size: 0.875rem;">No tags yet</p>';
      return;
    }

    tagCloud.innerHTML = sortedTags
      .map(([tag, count]) => {
        const isActive = this.filters.tags.has(tag);
        return `<button class="tag-btn ${isActive ? 'active' : ''}" data-tag="${sanitizeHTML(tag)}">${sanitizeHTML(tag)} (${count})</button>`;
      })
      .join('');

    // Attach tag filter listeners
    tagCloud.querySelectorAll('.tag-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tag = btn.dataset.tag;
        if (this.filters.tags.has(tag)) {
          this.filters.tags.delete(tag);
        } else {
          this.filters.tags.add(tag);
        }
        this.render();
      });
    });
  }

  /**
   * Update result count display
   * @param {number} count - Number of results
   */
  updateResultCount(count) {
    document.getElementById('resultCount').textContent = `${count} prompt${count !== 1 ? 's' : ''}`;
  }

  /**
   * Update total count in footer
   */
  updateTotalCount() {
    const total = this.store.getAllPrompts().length;
    document.getElementById('totalPrompts').textContent = `${total} prompt${total !== 1 ? 's' : ''}`;
  }

  /**
   * Update storage info in footer
   * @param {string} size - Storage size in KB
   */
  updateStorageInfo(size) {
    if (!size) {
      const data = localStorage.getItem(this.store.storageKey) || '';
      size = calculateSize(data);
    }
    document.getElementById('storageInfo').textContent = `${size} KB used`;
  }

  /**
   * Set active category filter
   * @param {string} category - Category name
   */
  setCategory(category) {
    this.filters.category = category;
    
    document.querySelectorAll('#categoryFilters .filter-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.category === category);
    });
    
    this.render();
  }

  /**
   * Clear all filters
   */
  clearFilters() {
    this.filters = {
      search: '',
      category: 'all',
      tags: new Set(),
      favorites: false,
      recent: false
    };
    
    document.getElementById('searchInput').value = '';
    this.setCategory('all');
    this.render();
  }

  /**
   * Update clear filters button visibility
   */
  updateClearFiltersButton() {
    const hasFilters = this.filters.search || 
                       this.filters.category !== 'all' || 
                       this.filters.tags.size > 0 ||
                       this.filters.favorites ||
                       this.filters.recent;
    
    document.getElementById('clearFilters').style.display = hasFilters ? 'inline-flex' : 'none';
  }

  /**
   * Toggle select all prompts
   */
  toggleSelectAll() {
    const visiblePrompts = this.getFilteredPrompts();
    
    if (this.selectedPrompts.size === visiblePrompts.length) {
      this.selectedPrompts.clear();
    } else {
      visiblePrompts.forEach(p => this.selectedPrompts.add(p.id));
    }
    
    this.render();
    this.updateBulkDeleteButton();
  }

  /**
   * Update bulk delete button visibility
   */
  updateBulkDeleteButton() {
    const btn = document.getElementById('bulkDeleteBtn');
    btn.style.display = this.selectedPrompts.size > 0 ? 'inline-flex' : 'none';
    btn.textContent = `Delete Selected (${this.selectedPrompts.size})`;
  }

  /**
   * Bulk delete selected prompts
   */
  bulkDelete() {
    if (this.selectedPrompts.size === 0) return;
    
    this.deletePromptIds = Array.from(this.selectedPrompts);
    document.getElementById('deleteMessage').textContent = 
      `Are you sure you want to delete ${this.deletePromptIds.length} selected prompt(s)?`;
    
    this.openModal('deleteModal');
  }

  /**
   * Toggle view mode
   */
  toggleView() {
    const views = ['card', 'list'];
    const currentIndex = views.indexOf(this.currentView);
    this.currentView = views[(currentIndex + 1) % views.length];
    
    const icon = this.currentView === 'card' ? '📋' : '🗂️';
    document.querySelector('#viewToggle .view-icon').textContent = icon;
    
    this.render();
  }

  /**
   * Toggle theme (dark/light mode)
   */
  toggleTheme() {
    const html = document.documentElement;
    const currentTheme = html.getAttribute('data-theme') || 'light';
    const newTheme = currentTheme === 'light' ? 'dark' : 'light';
    
    html.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    
    const icon = newTheme === 'dark' ? '☀️' : '🌙';
    document.querySelector('#themeToggle .theme-icon').textContent = icon;
  }

  /**
   * Load saved theme
   */
  loadTheme() {
    const savedTheme = localStorage.getItem('theme') || 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);
    
    const icon = savedTheme === 'dark' ? '☀️' : '🌙';
    document.querySelector('#themeToggle .theme-icon').textContent = icon;
  }

  /**
   * Open prompt modal for create/edit
   * @param {string|null} promptId - Prompt ID for edit mode
   */
  openPromptModal(promptId = null) {
    this.editingPromptId = promptId;
    const modal = document.getElementById('promptModal');
    const form = document.getElementById('promptForm');
    const title = document.getElementById('modalTitle');
    const submitBtn = document.getElementById('submitBtnText');

    form.reset();

    if (promptId) {
      const prompt = this.store.getPromptById(promptId);
      if (!prompt) return;

      title.textContent = 'Edit Prompt';
      submitBtn.textContent = 'Update Prompt';

      document.getElementById('promptTitle').value = prompt.title;
      document.getElementById('promptContent').value = prompt.content;
      document.getElementById('promptDescription').value = prompt.description || '';
      document.getElementById('promptCategory').value = prompt.category;
      document.getElementById('promptFavorite').checked = prompt.favorite;
      document.getElementById('promptTags').value = prompt.tags.join(', ');
      document.getElementById('metaAuthor').value = prompt.metadata?.author || '';
      document.getElementById('metaVersion').value = prompt.metadata?.version || '';
      document.getElementById('metaNotes').value = prompt.metadata?.notes || '';

      this.updateCharCount(document.getElementById('promptTitle'), 100);
      this.updateCharCount(document.getElementById('promptDescription'), 500);
    } else {
      title.textContent = 'Add New Prompt';
      submitBtn.textContent = 'Save Prompt';
    }

    this.openModal('promptModal');
  }

  /**
   * Save prompt (create or update)
   */
  savePrompt() {
    const promptData = {
      title: document.getElementById('promptTitle').value.trim(),
      content: document.getElementById('promptContent').value.trim(),
      description: document.getElementById('promptDescription').value.trim(),
      category: document.getElementById('promptCategory').value,
      favorite: document.getElementById('promptFavorite').checked,
      tags: document.getElementById('promptTags').value
        .split(',')
        .map(t => t.trim().toLowerCase())
        .filter(t => t.length > 0)
        .filter((t, i, arr) => arr.indexOf(t) === i), // Remove duplicates
      metadata: {
        author: document.getElementById('metaAuthor').value.trim(),
        version: document.getElementById('metaVersion').value.trim(),
        notes: document.getElementById('metaNotes').value.trim()
      }
    };

    if (this.editingPromptId) {
      this.store.updatePrompt(this.editingPromptId, promptData);
    } else {
      this.store.createPrompt(promptData);
    }

    this.closeModal(document.getElementById('promptModal'));
    this.editingPromptId = null;
  }

  /**
   * Update character count display
   * @param {HTMLElement} input - Input element
   * @param {number} max - Maximum characters
   */
  updateCharCount(input, max) {
    const count = input.value.length;
    const counter = input.parentElement.querySelector('.char-count');
    if (counter) {
      counter.textContent = `${count}/${max}`;
      counter.style.color = count > max ? 'var(--color-danger)' : 'var(--color-text-muted)';
    }
  }

  /**
   * Open delete confirmation modal
   * @param {string} promptId - Prompt ID to delete
   */
  openDeleteModal(promptId) {
    this.deletePromptIds = [promptId];
    const prompt = this.store.getPromptById(promptId);
    
    if (prompt) {
      document.getElementById('deleteMessage').textContent = 
        `Are you sure you want to delete "${prompt.title}"?`;
    }
    
    this.openModal('deleteModal');
  }

  /**
   * Confirm delete action
   */
  confirmDelete() {
    if (!this.deletePromptIds || this.deletePromptIds.length === 0) return;

    if (this.deletePromptIds.length === 1) {
      this.store.deletePrompt(this.deletePromptIds[0]);
    } else {
      this.store.deleteMultiplePrompts(this.deletePromptIds);
    }

    this.selectedPrompts.clear();
    this.deletePromptIds = null;
    this.closeModal(document.getElementById('deleteModal'));
    this.updateBulkDeleteButton();
  }

  /**
   * Open export modal
   */
  openExportModal() {
    this.openModal('exportModal');
  }

  /**
   * Confirm export action
   */
  confirmExport() {
    const format = document.querySelector('input[name="exportFormat"]:checked').value;
    const scope = document.querySelector('input[name="exportScope"]:checked').value;

    let prompts;
    switch (scope) {
      case 'all':
        prompts = this.store.getAllPrompts();
        break;
      case 'filtered':
        prompts = this.getFilteredPrompts();
        break;
      case 'favorites':
        prompts = this.store.getAllPrompts().filter(p => p.favorite);
        break;
      default:
        prompts = this.store.getAllPrompts();
    }

    if (prompts.length === 0) {
      this.showToast('No prompts to export', 'warning');
      return;
    }

    ExportManager.export(prompts, format);
    this.closeModal(document.getElementById('exportModal'));
  }

  /**
   * Open import modal
   */
  openImportModal() {
    document.getElementById('importFile').value = '';
    document.getElementById('importPreview').style.display = 'none';
    document.getElementById('confirmImport').disabled = true;
    this.importData = null;
    this.openModal('importModal');
  }

  /**
   * Handle import file selection
   * @param {Event} event - File input change event
   */
  handleImportFile(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        
        // Validate import data
        if (!data.prompts || !Array.isArray(data.prompts)) {
          throw new Error('Invalid import file format');
        }

        this.importData = data.prompts;
        
        // Show preview
        const preview = document.getElementById('importPreview');
        const stats = document.getElementById('importStats');
        
        stats.textContent = `Found ${this.importData.length} prompt(s) to import.`;
        preview.style.display = 'block';
        document.getElementById('confirmImport').disabled = false;

      } catch (error) {
        this.showToast('Invalid import file. Please select a valid JSON export.', 'error');
        console.error('Import error:', error);
      }
    };

    reader.readAsText(file);
  }

  /**
   * Confirm import action
   */
  confirmImport() {
    if (!this.importData) return;

    const strategy = document.querySelector('input[name="importStrategy"]:checked').value;
    this.store.importPrompts(this.importData, strategy);
    
    this.importData = null;
    this.closeModal(document.getElementById('importModal'));
  }

  /**
   * Open modal
   * @param {string} modalId - Modal element ID
   */
  openModal(modalId) {
    const modal = document.getElementById(modalId);
    modal.style.display = 'flex';
    
    // Focus first input if exists
    setTimeout(() => {
      const firstInput = modal.querySelector('input, textarea, select');
      if (firstInput) firstInput.focus();
    }, 100);
  }

  /**
   * Close modal
   * @param {HTMLElement} modal - Modal element
   */
  closeModal(modal) {
    modal.style.display = 'none';
  }

  /**
   * Show toast notification
   * @param {string} message - Notification message
   * @param {string} type - Notification type (success, error, warning)
   */
  showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icons = {
      success: '✅',
      error: '❌',
      warning: '⚠️'
    };

    toast.innerHTML = `
      <span class="toast-icon">${icons[type] || icons.success}</span>
      <span class="toast-message">${sanitizeHTML(message)}</span>
      <button class="toast-close">×</button>
    `;

    container.appendChild(toast);

    // Auto remove after 5 seconds
    const timeout = setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 300);
    }, 5000);

    // Manual close
    toast.querySelector('.toast-close').addEventListener('click', () => {
      clearTimeout(timeout);
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 300);
    });
  }

  /**
   * Handle keyboard shortcuts
   * @param {KeyboardEvent} event - Keyboard event
   */
  handleKeyboard(event) {
    // Escape key to close modals
    if (event.key === 'Escape') {
      document.querySelectorAll('.modal').forEach(modal => {
        if (modal.style.display === 'flex') {
          this.closeModal(modal);
        }
      });
    }

    // Ctrl/Cmd + N for new prompt
    if ((event.ctrlKey || event.metaKey) && event.key === 'n') {
      event.preventDefault();
      this.openPromptModal();
    }

    // Ctrl/Cmd + F for search
    if ((event.ctrlKey || event.metaKey) && event.key === 'f') {
      event.preventDefault();
      document.getElementById('searchInput').focus();
    }
  }
}

/* ==========================================================================
   Application Initialization
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  // Initialize store
  const store = new PromptStore();
  
  // Initialize UI
  const ui = new UIManager(store);
  
  // Global error handler
  window.addEventListener('error', (event) => {
    console.error('Application error:', event.error);
    eventBus.emit('notification:show', {
      message: 'An unexpected error occurred',
      type: 'error'
    });
  });

  // Console welcome message
  console.log('%c🚀 Prompt Management Dashboard', 'font-size: 16px; font-weight: bold; color: #2563eb;');
  console.log('%cVersion 1.0.0', 'color: #64748b;');
  console.log('%cReady to manage your prompts!', 'color: #10b981;');
});
