/* Tool register feature methods, loaded before the main app is initialized. */
Object.assign(SolarTrackingApp.prototype, {
  async loadEquipmentData() {
    try {
      if (this.isMockMode) {
        this.toolAssets = JSON.parse(localStorage.getItem('solartrack_tool_assets') || '[]');
        this.toolEvents = JSON.parse(localStorage.getItem('solartrack_tool_events') || '[]');
        this.toolCategories = JSON.parse(localStorage.getItem('solartrack_tool_categories') || '[]');
        this.toolCategories = [...new Set([...this.toolCategories, ...this.toolAssets.map(tool => tool.category).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'th'));
        const tools = this.toolAssets;
        this.toolRegistry = {
          tools,
          recent: this.toolEvents.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 12).map(event => {
            const tool = tools.find(item => Number(item.id) === Number(event.tool_id));
            return { ...event, asset_code: tool?.asset_code || '', tool_name: tool?.name || '' };
          }),
          stats: {
            total: tools.length,
            available: tools.filter(tool => tool.status === 'available').length,
            pending: tools.filter(tool => tool.status === 'pending_approval').length,
            borrowed: tools.filter(tool => tool.status === 'borrowed').length,
            repair: tools.filter(tool => ['maintenance', 'damaged', 'lost'].includes(tool.status)).length
          }
        };
      } else {
        this.toolRegistry = await this.requestJson('/api/tools');
        this.toolAssets = this.toolRegistry.tools || [];
        this.toolEvents = this.toolRegistry.recent || [];
        const categoryResult = await this.requestJson('/api/tool-categories');
        this.toolCategories = categoryResult.categories || [];
      }
      this.renderToolRegistry();
      this.renderToolCheckoutPage();
      const deepLinkToolId = new URLSearchParams(window.location.search).get('tool');
      if (deepLinkToolId && !this.openedToolDeepLink) {
        this.openedToolDeepLink = true;
        await this.openToolDetail(deepLinkToolId);
      }
    } catch (error) {
      console.error('Unable to load tool register:', error);
      this.showToast(`โหลดทะเบียนเครื่องมือไม่สำเร็จ: ${error.message}`, 'error');
    }
  },

  renderToolRegistry() {
    const rowsContainer = document.getElementById('tool-register-rows');
    if (!rowsContainer) return;
    this.toolSelectionMode ||= false;
    this.selectedToolIds ||= new Set();
    this.renderToolCategoryOptions();
    const stats = this.toolRegistry?.stats || {};
    for (const [key, value] of Object.entries({ total: 'total', available: 'available', pending: 'pending', borrowed: 'borrowed', repair: 'repair' })) {
      const target = document.getElementById(`tool-stat-${key}`);
      if (target) target.textContent = String(stats[value] || 0);
    }
    const autoCodeField = document.getElementById('tool-auto-code');
    if (autoCodeField) autoCodeField.value = this.nextToolAssetCode();
    const query = (document.getElementById('tool-register-search')?.value || '').trim().toLocaleLowerCase();
    const status = document.getElementById('tool-register-status')?.value || 'all';
    const filtered = (this.toolAssets || []).filter(tool => {
      const searchable = [tool.asset_code, tool.name, tool.serial_number, tool.category, tool.location, tool.current_holder, tool.current_project]
        .filter(Boolean).join(' ').toLocaleLowerCase();
      return (!query || searchable.includes(query)) && (status === 'all' || tool.status === status);
    });
    rowsContainer.innerHTML = filtered.length ? filtered.map(tool => {
      const borrowed = tool.status === 'borrowed' || tool.status === 'pending_approval';
      const selectable = tool.status === 'available';
      const selected = this.selectedToolIds.has(Number(tool.id));
      const place = borrowed ? tool.current_project : tool.location;
      const model = [tool.brand, tool.model].filter(Boolean).join(' ');
      return `<tr class="group transition-colors ${!selectable ? 'bg-slate-50 opacity-55' : 'hover:bg-violet-50/40'} ${selected ? 'bg-violet-50 ring-1 ring-inset ring-violet-200' : ''}">
        <td class="px-3 py-3 sm:px-4"><div class="flex min-w-52 items-center gap-3">${tool.photo ? `<img src="${this.escapeHtml(tool.photo)}" alt="" class="h-12 w-12 shrink-0 rounded-xl border border-slate-200 bg-white object-cover">` : `<div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600"><i data-lucide="wrench" class="h-5 w-5"></i></div>`}<div class="min-w-0"><div class="flex flex-wrap items-center gap-2"><span class="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600">${this.escapeHtml(tool.asset_code)}</span><span class="truncate text-sm font-bold text-slate-900">${this.escapeHtml(tool.name)}</span></div><div class="mt-1 truncate text-[11px] text-slate-500">${this.escapeHtml(model || tool.category || 'ไม่ระบุรุ่น')}${tool.serial_number ? ` · S/N ${this.escapeHtml(tool.serial_number)}` : ''}</div></div></div></td>
        <td class="px-3 py-3 sm:px-4"><span class="inline-flex rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600">${this.escapeHtml(tool.category || 'ไม่ระบุหมวด')}</span></td>
        <td class="px-3 py-3 sm:px-4"><div class="max-w-48 truncate text-xs font-semibold text-slate-800">${this.escapeHtml(place || '-')}</div><div class="mt-1 text-[11px] text-slate-500">${borrowed ? `ผู้ถือครอง: ${this.escapeHtml(tool.current_holder || '-')}` : 'จุดเก็บเครื่องมือ'}</div></td>
        <td class="px-3 py-3 sm:px-4">${this.toolStatusPill(tool.status)}</td>
        <td class="px-3 py-3 text-right sm:px-4"><div class="flex justify-end gap-1.5">${this.toolSelectionMode ? selectable ? `<button type="button" onclick="app.toggleToolSelection(${Number(tool.id)})" class="rounded-lg px-3 py-2 text-[11px] font-bold ${selected ? 'bg-violet-600 text-white' : 'bg-violet-50 text-violet-700'}">${selected ? 'เลือกแล้ว' : '+ เลือก'}</button>` : `<span class="rounded-lg bg-slate-200 px-3 py-2 text-[10px] font-semibold text-slate-500">${borrowed ? 'เบิกอยู่' : 'เลือกไม่ได้'}</span>` : `<button type="button" onclick="app.editToolAsset(${Number(tool.id)})" aria-label="แก้ไข ${this.escapeHtml(tool.name)}" class="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 transition hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700"><i data-lucide="pencil" class="h-3.5 w-3.5"></i></button><button type="button" onclick="app.openToolDetail(${Number(tool.id)})" aria-label="ดูรายละเอียด ${this.escapeHtml(tool.name)}" class="rounded-lg border border-violet-200 bg-violet-50 p-2 text-violet-700 transition hover:bg-violet-100"><i data-lucide="arrow-up-right" class="h-3.5 w-3.5"></i></button>`}</div></td>
      </tr>`;
    }).join('') : `<tr><td colspan="5" class="p-8 text-center text-xs text-slate-400">${this.toolAssets?.length ? 'ไม่พบเครื่องมือตามตัวกรอง' : 'ยังไม่มีเครื่องมือในทะเบียน กด “ลงทะเบียนเครื่องมือ” เพื่อเริ่มต้น'}</td></tr>`;
    this.renderToolSelectionCart();
    const recentContainer = document.getElementById('tool-recent-activity');
    if (recentContainer) {
      const recent = this.toolRegistry?.recent || [];
      recentContainer.innerHTML = recent.length ? `<div class="space-y-2">${recent.map(event => `
        <article class="rounded-xl border border-slate-200 bg-white p-3 transition hover:border-violet-200 hover:bg-violet-50/30">
          <div class="flex items-start justify-between gap-3"><div class="min-w-0"><div class="text-xs font-bold text-slate-900">${this.escapeHtml(event.title)}</div><div class="mt-1 truncate text-xs font-semibold text-violet-700">${this.escapeHtml(event.tool_name || '-')}</div></div><span class="shrink-0 rounded-md bg-slate-100 px-1.5 py-1 font-mono text-[10px] font-bold text-slate-600">${this.escapeHtml(event.asset_code || '-')}</span></div>
          <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-2 text-[10px] text-slate-500"><span class="inline-flex items-center gap-1"><i data-lucide="map-pin" class="h-3 w-3"></i>${this.escapeHtml(event.project_name || event.detail || '-')}</span><span>${this.formatToolDate(event.created_at)}</span></div>
          <div class="mt-1 text-[10px] text-slate-400">${event.requested_by ? `ผู้เบิก ${this.escapeHtml(event.requested_by)} · ` : ''}${event.event_type === 'checkout_request' ? 'พยาน' : 'บันทึกโดย'} ${this.escapeHtml(event.actor || '-')}</div>
        </article>`).join('')}</div>` : '<div class="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-400">ยังไม่มีประวัติกิจกรรม</div>';
    }
    this.refreshIcons();
  },

  renderToolCategoryOptions(selectedValue) {
    const select = document.getElementById('tool-category-select');
    if (!select) return;
    const selected = selectedValue ?? select.value;
    const categories = [...new Set(this.toolCategories || [])];
    if (selected && !categories.includes(selected)) categories.push(selected);
    select.innerHTML = `<option value="">เลือกหมวดหมู่</option>${categories.map(category => `<option value="${this.escapeHtml(category)}">${this.escapeHtml(category)}</option>`).join('')}`;
    select.value = selected || '';
  },

  toggleToolSelectionMode() {
    this.toolSelectionMode = !this.toolSelectionMode;
    this.selectedToolIds = new Set();
    this.renderToolRegistry();
  },

  toggleToolSelection(id) {
    this.selectedToolIds ||= new Set();
    const tool = (this.toolAssets || []).find(item => Number(item.id) === Number(id));
    if (!tool || tool.status !== 'available') return;
    if (this.selectedToolIds.has(Number(id))) this.selectedToolIds.delete(Number(id));
    else this.selectedToolIds.add(Number(id));
    this.renderToolRegistry();
    this.renderToolCheckoutPage();
  },

  renderToolSelectionCart() {
    const cart = document.getElementById(this.currentView === 'tool-checkout' ? 'tool-checkout-cart' : 'tool-selection-cart');
    if (!cart) return;
    cart.classList.toggle('hidden', !this.toolSelectionMode);
    if (!this.toolSelectionMode) return;
    const selected = [...(this.selectedToolIds || [])].map(id => (this.toolAssets || []).find(tool => Number(tool.id) === Number(id))).filter(tool => tool?.status === 'available');
    this.selectedToolIds = new Set(selected.map(tool => Number(tool.id)));
    cart.innerHTML = `<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div class="min-w-0"><div class="text-sm font-bold text-violet-900">ตะกร้าเครื่องมือ <span class="ml-1 rounded-full bg-violet-200 px-2 py-0.5 text-xs">${selected.length}</span></div>${selected.length ? `<div class="mt-1 flex flex-wrap gap-1.5">${selected.map(tool => `<span class="rounded-md border border-violet-100 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600">${this.escapeHtml(tool.asset_code)} · ${this.escapeHtml(tool.name)}</span>`).join('')}</div>` : '<div class="mt-1 text-xs text-violet-700">เลือกเครื่องมือที่พร้อมใช้งานจากรายการด้านบน</div>'}</div><button type="button" ${selected.length ? '' : 'disabled'} onclick="app.openToolBulkCheckout()" class="shrink-0 rounded-xl px-4 py-2.5 text-xs font-bold ${selected.length ? 'bg-violet-600 text-white hover:bg-violet-700' : 'cursor-not-allowed bg-slate-200 text-slate-400'}">เบิกเครื่องมือ ${selected.length} รายการ</button></div>`;
  },

  renderToolCheckoutPage() {
    const host = document.getElementById('tool-checkout-items');
    if (!host) return;
    this.selectedToolIds ||= new Set();
    const availableCount = (this.toolAssets || []).filter(tool => tool.status === 'available').length;
    const borrowedCount = (this.toolAssets || []).filter(tool => ['borrowed', 'pending_approval'].includes(tool.status)).length;
    const availableNode = document.getElementById('tool-checkout-available-count');
    const borrowedNode = document.getElementById('tool-checkout-borrowed-count');
    if (availableNode) availableNode.textContent = String(availableCount);
    if (borrowedNode) borrowedNode.textContent = String(borrowedCount);
    const query = (document.getElementById('tool-checkout-search')?.value || '').trim().toLocaleLowerCase();
    const tools = (this.toolAssets || []).filter(tool => [tool.asset_code, tool.name, tool.brand, tool.model, tool.serial_number, tool.category, tool.current_holder, tool.current_project].filter(Boolean).join(' ').toLocaleLowerCase().includes(query));
    host.innerHTML = tools.length ? tools.map(tool => {
      const available = tool.status === 'available';
      const borrowed = ['borrowed', 'pending_approval'].includes(tool.status);
      const selected = this.selectedToolIds.has(Number(tool.id));
      const model = [tool.brand, tool.model].filter(Boolean).join(' ') || tool.category || 'ไม่ระบุรุ่น';
      return `<article class="tool-checkout-card flex flex-col rounded-2xl border ${selected ? 'border-violet-300 bg-violet-50 ring-1 ring-violet-200' : available ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-55'} p-3 shadow-sm"><div class="flex items-start gap-3">${tool.photo ? `<img src="${this.escapeHtml(tool.photo)}" alt="" class="tool-checkout-photo h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover">` : `<div class="tool-checkout-photo flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600"><i data-lucide="wrench" class="h-6 w-6"></i></div>`}<div class="min-w-0 flex-1"><div class="flex flex-wrap items-center gap-2"><span class="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600">${this.escapeHtml(tool.asset_code)}</span>${this.toolStatusPill(tool.status)}</div><h3 class="mt-1 truncate text-sm font-bold text-slate-900">${this.escapeHtml(tool.name)}</h3><p class="mt-0.5 truncate text-[11px] text-slate-500">${this.escapeHtml(model)}${tool.serial_number ? ` · S/N ${this.escapeHtml(tool.serial_number)}` : ''}</p>${borrowed ? `<p class="mt-1 text-[11px] text-slate-500">${this.escapeHtml(tool.current_project || '-')} · ${this.escapeHtml(tool.current_holder || '-')}</p>` : `<p class="mt-1 text-[11px] text-slate-500">เก็บที่ ${this.escapeHtml(tool.location || '-')}</p>`}</div></div><div class="mt-3 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-2"><button type="button" onclick="app.openToolDetail(${Number(tool.id)})" class="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200">รายละเอียด / ประวัติ</button>${available ? `<button type="button" onclick="app.toggleToolSelection(${Number(tool.id)})" class="rounded-lg px-3 py-2 text-xs font-bold ${selected ? 'bg-violet-600 text-white' : 'bg-violet-50 text-violet-700 hover:bg-violet-100'}">${selected ? 'เอาออกจากตะกร้า' : '+ เพิ่มในตะกร้า'}</button>` : borrowed ? `<button type="button" onclick="app.openToolEventForm('return', ${Number(tool.id)})" class="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100">คืนเครื่องมือนี้</button>` : '<span class="rounded-lg bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-500">ยังทำรายการไม่ได้</span>'}</div></article>`;
    }).join('') : '<div class="col-span-full rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">ไม่พบเครื่องมือตามคำค้นหา</div>';
    this.renderToolSelectionCart();
    this.refreshIcons();
  },

  openToolCategoryManager() {
    this.renderToolCategoryManager();
    const modal = document.getElementById('tool-category-modal');
    modal?.classList.remove('hidden');
    modal?.classList.add('flex');
    this.refreshIcons();
  },

  closeToolCategoryManager() {
    const modal = document.getElementById('tool-category-modal');
    modal?.classList.add('hidden');
    modal?.classList.remove('flex');
  },

  renderToolCategoryManager() {
    const list = document.getElementById('tool-category-list');
    if (!list) return;
    const categories = this.toolCategories || [];
    list.innerHTML = categories.length ? categories.map(category => {
      const inUse = (this.toolAssets || []).some(tool => String(tool.category || '').toLocaleLowerCase() === category.toLocaleLowerCase());
      return `<div class="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"><span class="min-w-0 truncate text-sm font-semibold text-slate-800">${this.escapeHtml(category)}${inUse ? '<span class="ml-2 text-[10px] font-normal text-slate-400">มีเครื่องมือใช้งาน</span>' : ''}</span><button type="button" data-category="${this.escapeHtml(category)}" ${inUse ? 'disabled title="หมวดหมู่ที่มีเครื่องมือใช้งานลบไม่ได้"' : ''} onclick="app.deleteToolCategoryFromButton(this)" class="rounded-lg px-2 py-1.5 text-[11px] font-semibold ${inUse ? 'cursor-not-allowed text-slate-300' : 'text-rose-600 hover:bg-rose-50'}">ลบ</button></div>`;
    }).join('') : '<div class="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">ยังไม่มีหมวดหมู่ เพิ่มหมวดหมู่เพื่อใช้ตอนลงทะเบียน</div>';
  },

  async addToolCategory(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get('name') || '').trim();
    if (!name) return;
    try {
      if (this.isMockMode) {
        if ((this.toolCategories || []).some(category => category.toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error('มีหมวดหมู่นี้อยู่แล้ว');
        this.toolCategories = [...(this.toolCategories || []), name].sort((a, b) => a.localeCompare(b, 'th'));
        localStorage.setItem('solartrack_tool_categories', JSON.stringify(this.toolCategories));
      } else {
        const result = await this.requestJson('/api/tool-categories', { method: 'POST', body: { name } });
        this.toolCategories = result.categories || [];
      }
      form.reset();
      this.renderToolCategoryManager();
      this.renderToolCategoryOptions();
      this.showToast('เพิ่มหมวดหมู่แล้ว', 'success');
    } catch (error) { this.showToast(`เพิ่มหมวดหมู่ไม่สำเร็จ: ${error.message}`, 'error'); }
  },

  async deleteToolCategory(name) {
    try {
      if (this.isMockMode) {
        if ((this.toolAssets || []).some(tool => String(tool.category || '').toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error('หมวดหมู่นี้มีเครื่องมือใช้งานอยู่ ลบไม่ได้');
        this.toolCategories = (this.toolCategories || []).filter(category => category.toLocaleLowerCase() !== name.toLocaleLowerCase());
        localStorage.setItem('solartrack_tool_categories', JSON.stringify(this.toolCategories));
      } else {
        const result = await this.requestJson(`/api/tool-categories/${encodeURIComponent(name)}`, { method: 'DELETE' });
        this.toolCategories = result.categories || [];
      }
      this.renderToolCategoryManager();
      this.renderToolCategoryOptions();
      this.showToast('ลบหมวดหมู่แล้ว', 'success');
    } catch (error) { this.showToast(`ลบหมวดหมู่ไม่สำเร็จ: ${error.message}`, 'error'); }
  },

  deleteToolCategoryFromButton(button) {
    return this.deleteToolCategory(button?.dataset?.category || '');
  },

  toolStatusPill(status) {
    const labels = { available: 'พร้อมใช้งาน', pending_approval: 'รออนุมัติ', borrowed: 'อยู่หน้างาน', maintenance: 'กำลังซ่อม', damaged: 'ชำรุด', lost: 'สูญหาย' };
    const styles = { available: 'bg-emerald-50 text-emerald-700', pending_approval: 'bg-amber-50 text-amber-700', borrowed: 'bg-blue-50 text-blue-700', maintenance: 'bg-amber-50 text-amber-700', damaged: 'bg-rose-50 text-rose-700', lost: 'bg-slate-200 text-slate-700' };
    return `<span class="inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${styles[status] || 'bg-slate-100 text-slate-600'}">${labels[status] || this.escapeHtml(status || 'ไม่ระบุ')}</span>`;
  },

  formatToolDate(value) {
    if (!value) return '-';
    const normalized = typeof value === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
      ? `${value.replace(' ', 'T')}Z`
      : value;
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? this.escapeHtml(value) : date.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
  },

  nextToolAssetCode() {
    const nextSequence = Math.max(0, ...(this.toolAssets || []).map(tool => Number(/^TL-(\d+)$/i.exec(String(tool.asset_code || ''))?.[1]) || 0)) + 1;
    return `TL-${String(nextSequence).padStart(4, '0')}`;
  },

  toggleToolRegistration(force) {
    const panel = document.getElementById('tool-registration-panel');
    if (!panel) return;
    const shouldShow = typeof force === 'boolean' ? force : panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !shouldShow);
    panel.classList.toggle('flex', shouldShow);
    if (shouldShow) {
      const autoCodeField = document.getElementById('tool-auto-code');
      if (autoCodeField) autoCodeField.value = this.nextToolAssetCode();
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  },

  async editToolAsset(id) {
    const panel = document.getElementById('tool-registration-panel');
    if (!panel) return;
    try {
      let tool;
      if (this.isMockMode) {
        tool = (this.toolAssets || []).find(item => Number(item.id) === Number(id));
        if (!tool) throw new Error('ไม่พบเครื่องมือ');
      } else {
        const result = await this.requestJson(`/api/tools/${encodeURIComponent(id)}`);
        tool = result.tool;
      }
      this.editingToolId = Number(tool.id);
      const form = document.getElementById('tool-asset-form');
      const set = (name, value) => { const field = form?.elements?.[name]; if (field) field.value = value ?? ''; };
      this.renderToolCategoryOptions(tool.category || '');
      set('name', tool.name);
      set('category', tool.category);
      set('location', tool.location);
      set('brand', tool.brand);
      set('model', tool.model);
      set('serial_number', tool.serial_number);
      set('purchase_date', tool.purchase_date);
      set('condition_note', tool.condition_note);
      set('actor', '');
      const autoCodeField = document.getElementById('tool-auto-code');
      if (autoCodeField) autoCodeField.value = tool.asset_code || '';
      const photoInput = form?.querySelector('input[name="photo"]');
      if (photoInput) photoInput.value = '';
      this.editingToolExistingPhoto = tool.photo || '';
      const wrap = document.getElementById('tool-photo-preview-wrap');
      const img = document.getElementById('tool-photo-preview');
      if (img && wrap) {
        if (tool.photo) {
          img.src = tool.photo;
          wrap.classList.remove('hidden');
        } else wrap.classList.add('hidden');
      }
      const header = panel.querySelector('h3');
      const submit = form?.querySelector('button[type="submit"]');
      if (header) header.textContent = `แก้ไขเครื่องมือ · ${tool.asset_code || tool.name}`;
      if (submit) submit.textContent = 'บันทึกการแก้ไข';
      const cancel = form?.querySelector('button[type="button"]');
      if (cancel) cancel.setAttribute('onclick', 'app.cancelToolEdit()');
      panel.classList.remove('hidden');
      panel.classList.add('flex');
    } catch (error) {
      this.showToast(`เปิดหน้าแก้ไขไม่สำเร็จ: ${error.message}`, 'error');
    }
  },

  cancelToolEdit() {
    this.editingToolId = null;
    this.editingToolExistingPhoto = '';
    const form = document.getElementById('tool-asset-form');
    form?.reset();
    document.getElementById('tool-photo-preview-wrap')?.classList.add('hidden');
    const panel = document.getElementById('tool-registration-panel');
    const header = panel?.querySelector('h3');
    const submit = form?.querySelector('button[type="submit"]');
    if (header) header.textContent = 'ลงทะเบียนเครื่องมือใหม่';
    if (submit) submit.textContent = 'บันทึกทะเบียน';
    const cancel = form?.querySelector('button[type="button"]');
    if (cancel) cancel.setAttribute('onclick', 'app.toggleToolRegistration(false)');
    this.toggleToolRegistration(false);
  },

  async saveToolAsset(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form));
    const editingId = this.editingToolId || null;
    try {
      const photo = await this.readToolPhotoFile(form);
      if (photo) payload.photo = photo;
      else delete payload.photo;
      if (editingId && this.editingToolExistingPhoto) payload.existing_photo = this.editingToolExistingPhoto;
      if (this.isMockMode) {
        this.toolAssets ||= [];
        this.toolEvents ||= [];
        const now = new Date().toISOString();
        if (editingId) {
          const tool = this.toolAssets.find(item => Number(item.id) === Number(editingId));
          if (!tool) throw new Error('ไม่พบเครื่องมือที่ต้องการแก้ไข');
          Object.assign(tool, {
            name: payload.name.trim(),
            category: payload.category || '',
            brand: payload.brand || '',
            model: payload.model || '',
            serial_number: payload.serial_number || '',
            location: payload.location || '',
            condition_note: payload.condition_note || '',
            purchase_date: payload.purchase_date || '',
            photo: photo || this.editingToolExistingPhoto || '',
            updated_at: now
          });
        } else {
          const nextId = Math.max(0, ...this.toolAssets.map(tool => Number(tool.id) || 0)) + 1;
          const assetCode = this.nextToolAssetCode();
          const tool = { id: nextId, ...payload, asset_code: assetCode, name: payload.name.trim(), status: 'available', current_holder: '', current_project: '', expected_return_at: '', created_at: now, updated_at: now };
          this.toolAssets.push(tool);
          this.toolEvents.push({ id: Date.now() + 1, tool_id: tool.id, event_type: 'registered', title: 'ลงทะเบียนเครื่องมือ', actor: payload.actor || '', detail: payload.condition_note || '', created_at: now });
        }
        localStorage.setItem('solartrack_tool_assets', JSON.stringify(this.toolAssets));
        localStorage.setItem('solartrack_tool_events', JSON.stringify(this.toolEvents));
      } else {
        await this.requestJson(editingId ? `/api/tools/${encodeURIComponent(editingId)}` : '/api/tools', {
          method: editingId ? 'PUT' : 'POST',
          body: payload
        });
      }
      const wasEditing = Boolean(editingId);
      this.editingToolId = null;
      this.editingToolExistingPhoto = '';
      form.reset();
      document.getElementById('tool-photo-preview-wrap')?.classList.add('hidden');
      const header = document.getElementById('tool-registration-panel')?.querySelector('h3');
      const submit = form.querySelector('button[type="submit"]');
      if (header) header.textContent = 'ลงทะเบียนเครื่องมือใหม่';
      if (submit) submit.textContent = 'บันทึกทะเบียน';
      const cancel = form.querySelector('button[type="button"]');
      if (cancel) cancel.setAttribute('onclick', 'app.toggleToolRegistration(false)');
      this.toggleToolRegistration(false);
      await this.loadEquipmentData();
      this.showToast(wasEditing ? 'บันทึกการแก้ไขเครื่องมือแล้ว' : 'ลงทะเบียนเครื่องมือแล้ว', 'success');
    } catch (error) {
      this.showToast(`บันทึกทะเบียนไม่สำเร็จ: ${error.message}`, 'error');
    }
  },

  previewToolPhoto(input) {
    const wrap = document.getElementById('tool-photo-preview-wrap');
    const img = document.getElementById('tool-photo-preview');
    if (!input || !input.files?.[0]) {
      wrap?.classList.add('hidden');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (img && wrap) {
        img.src = reader.result;
        wrap.classList.remove('hidden');
      }
    };
    reader.readAsDataURL(input.files[0]);
  },

  readToolPhotoFile(form) {
    return new Promise((resolve) => {
      const input = form.querySelector('input[name="photo"]');
      const file = input?.files?.[0];
      input.value = '';
      document.getElementById('tool-photo-preview-wrap')?.classList.add('hidden');
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onerror = () => resolve(null);
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(null);
        img.onload = () => {
          try {
            const maxSide = 1024;
            const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.82));
          } catch {
            resolve(String(reader.result || '') || null);
          }
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  },

  async openToolDetail(id) {
    try {
      let result;
      if (this.isMockMode) {
        const tool = this.toolAssets.find(item => Number(item.id) === Number(id));
        if (!tool) throw new Error('ไม่พบเครื่องมือ');
        result = { tool, events: this.toolEvents.filter(item => Number(item.tool_id) === Number(id)).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))) };
      } else result = await this.requestJson(`/api/tools/${encodeURIComponent(id)}`);
      this.selectedTool = result.tool;
      this.selectedToolEvents = result.events || [];
      this.renderToolDetail();
      const modal = document.getElementById('tool-detail-modal');
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      this.refreshIcons();
    } catch (error) {
      this.showToast(`เปิดรายละเอียดไม่สำเร็จ: ${error.message}`, 'error');
    }
  },

  renderToolDetail() {
    const tool = this.selectedTool;
    const title = document.getElementById('tool-detail-title');
    const content = document.getElementById('tool-detail-content');
    if (!tool || !content) return;
    title.textContent = `${tool.name} · ${tool.asset_code}`;
    const actions = this.qrToolMode
      ? (tool.status === 'available'
        ? [['checkout_request', 'เบิกและอนุมัติทันที', 'arrow-up-right']]
        : tool.status === 'borrowed' ? [['return', 'คืนเครื่องมือ', 'corner-down-left']] : [])
      : tool.status === 'available'
      ? [['checkout_request', 'เบิกและอนุมัติทันที', 'arrow-up-right'], ['maintenance', 'ส่งซ่อม', 'wrench'], ['damaged', 'แจ้งชำรุด', 'triangle-alert'], ['lost', 'แจ้งสูญหาย', 'circle-help']]
      : tool.status === 'pending_approval'
        ? [['approve', 'อนุมัติ', 'circle-check'], ['reject', 'ปฏิเสธ', 'circle-x']]
      : tool.status === 'borrowed'
        ? [['return', 'รับคืน', 'corner-down-left'], ['damaged', 'แจ้งชำรุด', 'triangle-alert'], ['lost', 'แจ้งสูญหาย', 'circle-help']]
        : tool.status === 'maintenance'
          ? [['repair_complete', 'ปิดงานซ่อม', 'circle-check']]
          : tool.status === 'damaged'
            ? [['maintenance', 'ส่งซ่อม', 'wrench']]
            : [];
    const detailCards = [
      ['หมวดหมู่', tool.category], ['ยี่ห้อ / รุ่น', [tool.brand, tool.model].filter(Boolean).join(' / ')],
      ['Serial Number', tool.serial_number], ['สถานที่จัดเก็บ', tool.location], ['วันที่ซื้อ', tool.purchase_date],
      ['สภาพ / หมายเหตุ', tool.condition_note]
    ];
    const photoBlock = tool.photo
      ? `<div class="mt-4"><div class="text-[10px] font-semibold text-slate-400">รูปเครื่องมือ</div><a href="${tool.photo}" target="_blank" rel="noopener" class="mt-2 block"><img src="${tool.photo}" alt="รูป ${this.escapeHtml(tool.asset_code)}" class="max-h-64 w-auto cursor-zoom-in rounded-xl border border-slate-200 bg-white object-contain shadow-sm"></a></div>`
      : '';
    content.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3">${this.toolStatusPill(tool.status)}<div class="flex flex-wrap gap-2">${this.qrToolMode || this.currentView === 'tool-checkout' ? '' : `<button type="button" onclick="app.editToolAsset(${Number(tool.id)}); app.closeToolDetail()" class="flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-100"><i data-lucide="pencil" class="h-3.5 w-3.5"></i>แก้ไข / เปลี่ยนรูป</button><button type="button" onclick="app.toggleToolQr()" class="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-violet-50"><i data-lucide="qr-code" class="h-3.5 w-3.5"></i>QR Code</button>`}${this.currentView === 'tool-checkout' ? '' : actions.map(([type, label, icon]) => `<button type="button" onclick="app.openToolEventForm('${type}', ${Number(tool.id)})" class="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-violet-50 hover:text-violet-700"><i data-lucide="${icon}" class="h-3.5 w-3.5"></i>${label}</button>`).join('')}</div></div>
      <div id="tool-qr-content" class="mt-3 hidden rounded-xl border border-slate-200 bg-slate-50 p-4 text-center"><div id="tool-qr-code" class="mx-auto flex min-h-40 justify-center"></div><div class="mt-2 text-[11px] text-slate-500">สแกนเพื่อเปิดทะเบียนเครื่องมือนี้</div><button type="button" onclick="app.printToolQr()" class="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-bold text-white hover:bg-violet-700"><i data-lucide="printer" class="h-3.5 w-3.5"></i>พิมพ์สติกเกอร์ QR</button></div>
      ${['borrowed', 'pending_approval'].includes(tool.status) ? `<div class="mt-3 rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900">${tool.status === 'pending_approval' ? 'ผู้ขอเบิก' : 'ผู้ถือครอง'}: <b>${this.escapeHtml(tool.current_holder || '-')}</b> · ${this.escapeHtml(tool.current_project || '-')} ${tool.expected_return_at ? `· กำหนดคืน ${this.escapeHtml(tool.expected_return_at)}` : ''}</div>` : ''}
      ${photoBlock}
      <section class="mt-4 rounded-xl border border-slate-200 bg-white p-3"><h4 class="mb-2 text-xs font-bold text-slate-700">ข้อมูลประจำเครื่อง</h4><div class="grid grid-cols-2 gap-2 sm:grid-cols-3">${detailCards.map(([label, value]) => `<div class="min-h-16 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"><div class="text-[10px] font-semibold text-slate-500">${label}</div><div class="mt-1 break-words text-xs font-semibold text-slate-800">${this.escapeHtml(value || '-')}</div></div>`).join('')}</div></section>
      <div class="mt-5 border-t border-slate-100 pt-4"><h4 class="text-sm font-bold text-slate-800">ไทม์ไลน์เครื่องมือ</h4><div class="mt-3 ml-2 border-l-2 border-violet-100 pl-5">${this.selectedToolEvents.length ? this.selectedToolEvents.map(event => `<article class="relative pb-5 last:pb-0"><span class="absolute -left-[26px] top-1 h-3 w-3 rounded-full border-2 border-violet-300 bg-white"></span><div class="flex flex-wrap items-center justify-between gap-2"><b class="text-xs text-slate-800">${this.escapeHtml(event.title)}</b><time class="text-[10px] text-slate-400">${this.formatToolDate(event.created_at)}</time></div>${event.project_name ? `<div class="mt-1 text-xs text-violet-700">${this.escapeHtml(event.project_name)}</div>` : ''}${event.detail ? `<div class="mt-1 whitespace-pre-wrap text-xs text-slate-600">${this.escapeHtml(event.detail)}</div>` : ''}${event.requested_by ? `<div class="mt-1 text-[10px] text-slate-500">ผู้ขอเบิก ${this.escapeHtml(event.requested_by)}</div>` : ''}${event.photo ? `<img src="${this.escapeHtml(event.photo)}" alt="รูปตอนเบิก" class="mt-2 max-h-52 rounded-xl border border-slate-200 object-contain">` : ''}<div class="mt-1 text-[10px] text-slate-400">บันทึกโดย ${this.escapeHtml(event.actor || '-')}</div></article>`).join('') : '<div class="py-4 text-xs text-slate-400">ยังไม่มีประวัติ</div>'}</div></div>`;
    this.refreshIcons();
  },

  closeToolDetail() {
    const modal = document.getElementById('tool-detail-modal');
    modal?.classList.add('hidden');
    modal?.classList.remove('flex');
  },

  toggleToolQr() {
    const panel = document.getElementById('tool-qr-content');
    if (!panel) return;
    const show = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !show);
    if (!show) return;
    const qrRoot = document.getElementById('tool-qr-code');
    if (!window.QRCode) {
      qrRoot.textContent = 'โหลดตัวสร้าง QR Code ไม่สำเร็จ';
      return;
    }
    qrRoot.innerHTML = '';
    const url = `${window.location.origin}${window.location.pathname}?tool=${encodeURIComponent(this.selectedTool.id)}&scan=1`;
    new window.QRCode(qrRoot, { text: url, width: 180, height: 180 });
  },

  openToolRegistryQr() {
    const modal = document.getElementById('tool-registry-qr-modal');
    const root = document.getElementById('tool-registry-qr-code');
    if (!modal || !root) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    root.innerHTML = '';
    if (!window.QRCode) root.textContent = 'โหลดตัวสร้าง QR Code ไม่สำเร็จ';
    else {
      const url = `${window.location.origin}${window.location.pathname}?tool-checkout=1`;
      new window.QRCode(root, { text: url, width: 220, height: 220 });
    }
    this.refreshIcons();
  },

  closeToolRegistryQr() {
    const modal = document.getElementById('tool-registry-qr-modal');
    modal?.classList.add('hidden');
    modal?.classList.remove('flex');
  },

  printToolRegistryQr() {
    const root = document.getElementById('tool-registry-qr-code');
    const qrData = root?.querySelector('canvas')?.toDataURL('image/png') || root?.querySelector('img')?.src;
    if (!qrData) return this.showToast('ยังไม่มี QR Code ให้พิมพ์', 'warning');
    const printWindow = window.open('', '_blank', 'width=520,height=600');
    if (!printWindow) return this.showToast('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาตป๊อปอัป', 'warning');
    printWindow.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>QR เลือกเบิกเครื่องมือ</title><style>body{font-family:Arial,Tahoma,sans-serif;text-align:center;padding:32px;color:#111}.qr{width:260px;height:260px;object-fit:contain}h1{font-size:22px}p{font-size:14px;color:#555}</style></head><body><h1>เลือกเบิกเครื่องมือช่าง</h1><img class="qr" src="${qrData}" alt="QR เลือกเบิกเครื่องมือ"><p>สแกนเพื่อเปิดทะเบียนในโหมดเลือกเครื่องมือเพื่อเบิก</p><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),200))<\/script></body></html>`);
    printWindow.document.close();
    printWindow.focus();
  },

  async exportToolSummaryPdf() {
    const tools = (this.toolAssets || []).slice().sort((a, b) => String(a.asset_code).localeCompare(String(b.asset_code)));
    if (!tools.length) return this.showToast('ยังไม่มีเครื่องมือให้สรุป', 'warning');
    this.showToast('กำลังสร้าง QR Code ทั้งหมด...', 'success');
    const qrImages = await this.buildToolQrImages(tools);
    const statusLabels = { available: 'พร้อมใช้งาน', pending_approval: 'รออนุมัติ', borrowed: 'อยู่หน้างาน', maintenance: 'กำลังซ่อม', damaged: 'ชำรุด', lost: 'สูญหาย' };
    const escape = value => this.escapeHtml(value ?? '');
    const summaryRows = tools.map((tool, index) => `
      <tr>
        <td class="num">${index + 1}</td>
        <td><div class="code">${escape(tool.asset_code)}</div></td>
        <td>
          <div class="tname">${escape(tool.name)}</div>
          <div class="sub2">${escape([tool.brand, tool.model].filter(Boolean).join(' / ') || 'ไม่ระบุรุ่น')}${tool.serial_number ? ` · S/N: ${escape(tool.serial_number)}` : ''}</div>
          <div class="sub2">${escape(tool.status === 'borrowed' ? `หน้างาน: ${tool.current_project || '-'} · ${tool.current_holder || '-'}` : `จัดเก็บ: ${tool.location || '-'}`)}</div>
        </td>
        <td><span class="pill ${tool.status}">${escape(statusLabels[tool.status] || tool.status || '-')}</span></td>
        <td class="qr-cell"><img src="${qrImages.get(Number(tool.id)) || ''}" alt="QR ${escape(tool.asset_code)}"></td>
      </tr>`).join('');
    const stats = {
      total: tools.length,
      available: tools.filter(tool => tool.status === 'available').length,
      borrowed: tools.filter(tool => tool.status === 'borrowed').length,
      other: tools.filter(tool => ['maintenance', 'damaged', 'lost', 'pending_approval'].includes(tool.status)).length
    };
    const exportDate = new Date().toLocaleString('th-TH', { dateStyle: 'long', timeStyle: 'short' });
    const printWindow = window.open('', '_blank');
    if (!printWindow) return this.showToast('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาตป๊อปอัปสำหรับเว็บไซต์นี้', 'warning');
    printWindow.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>สรุปทะเบียนเครื่องมือช่าง</title><style>
      *{box-sizing:border-box}
      body{font-family:'Segoe UI',Tahoma,'Leelawadee UI',Arial,sans-serif;color:#1e293b;margin:0;font-size:10pt}
      .page{padding:12mm 10mm}
      header.doc{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2.5px solid #7c3aed;padding-bottom:3mm;margin-bottom:4mm}
      h1{font-size:16pt;margin:0;color:#4c1d95}
      .doc-sub{font-size:8.5pt;color:#64748b;margin-top:1mm}
      .chips{margin-bottom:4mm}.chips span{display:inline-block;border:1px solid #ddd6fe;background:#f5f3ff;border-radius:99px;padding:1mm 3.5mm;margin-right:2mm;font-size:8.5pt;font-weight:700;color:#5b21b6}
      table{width:100%;border-collapse:collapse;font-size:9pt}
      thead th{background:#7c3aed;color:#fff;text-align:left;padding:2.2mm 2.5mm;font-size:9pt;border:0.5pt solid #7c3aed}
      td{border:0.5pt solid #cbd5e1;padding:2mm 2.5mm;vertical-align:middle}
      tbody tr:nth-child(even){background:#f8fafc}
      td.num{text-align:center;color:#64748b;font-size:8.5pt;width:8mm}
      td.code{font-weight:800;font-size:9.5pt;white-space:nowrap;color:#312e81}
      .tname{font-weight:700;font-size:9.5pt}
      .sub2{font-size:7.5pt;color:#64748b;margin-top:0.6mm}
      .pill{display:inline-block;border-radius:99px;padding:0.8mm 2.5mm;font-size:7.5pt;font-weight:700;white-space:nowrap}
      .pill.available{background:#dcfce7;color:#15803d}.pill.pending_approval{background:#fef3c7;color:#b45309}
      .pill.borrowed{background:#dbeafe;color:#1d4ed8}.pill.maintenance{background:#fef3c7;color:#b45309}
      .pill.damaged{background:#ffe4e6;color:#be123c}.pill.lost{background:#e2e8f0;color:#475569}
      td.qr-cell{width:20mm;text-align:center;padding:1.5mm}
      td.qr-cell img{width:17mm;height:17mm;object-fit:contain;display:block;margin:0 auto}
      thead th.qr-h{text-align:center;width:20mm}
      tr{page-break-inside:avoid}
      footer.doc{margin-top:5mm;font-size:8pt;color:#94a3b8;display:flex;justify-content:space-between}
    </style></head><body>
      <section class="page">
        <header class="doc">
          <div><h1>สรุปรายการเครื่องมือช่าง</h1><div class="doc-sub">ทะเบียนรวมทุกตัว · ออกรายงานเมื่อ ${escape(exportDate)}</div></div>
        </header>
        <div class="chips"><span>รวม ${stats.total} รายการ</span><span>พร้อมใช้งาน ${stats.available}</span><span>อยู่หน้างาน ${stats.borrowed}</span><span>ซ่อม / ชำรุด / สูญหาย ${stats.other}</span></div>
        <table>
          <thead><tr><th>#</th><th>รหัส</th><th>รายละเอียดเครื่องมือ</th><th>สถานะ</th><th class="qr-h">QR Code</th></tr></thead>
          <tbody>${summaryRows}</tbody>
        </table>
        <footer class="doc"><span>สแกน QR หลังรายการเพื่อเปิดข้อมูลเครื่องมือชิ้นนั้นทันที</span><span>SolarTrack · ทะเบียนเครื่องมือช่าง</span></footer>
      </section>
      <script>window.addEventListener('load',()=>setTimeout(()=>window.print(),400))<\/script>
    </body></html>`);
    printWindow.document.close();
    printWindow.focus();
  },

  buildToolQrImages(tools) {
    return new Promise((resolve) => {
      const results = new Map();
      if (!window.QRCode) return resolve(results);
      const holder = document.createElement('div');
      holder.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(holder);
      let index = 0;
      const next = () => {
        if (index >= tools.length) {
          holder.remove();
          return resolve(results);
        }
        const tool = tools[index++];
        holder.innerHTML = '';
        const box = document.createElement('div');
        holder.appendChild(box);
        const url = `${window.location.origin}${window.location.pathname}?tool=${encodeURIComponent(tool.id)}&scan=1`;
        try {
          new window.QRCode(box, { text: url, width: 180, height: 180, correctLevel: window.QRCode.CorrectLevel ? window.QRCode.CorrectLevel.M : undefined });
        } catch { results.set(Number(tool.id), ''); return setTimeout(next, 0); }
        setTimeout(() => {
          const canvas = box.querySelector('canvas');
          const img = box.querySelector('img');
          const data = canvas?.toDataURL('image/png') || img?.src || '';
          results.set(Number(tool.id), data);
          next();
        }, 30);
      };
      next();
    });
  },

  printToolQr() {
    const tool = this.selectedTool;
    const qrRoot = document.getElementById('tool-qr-code');
    if (!tool || !qrRoot) return;
    const canvas = qrRoot.querySelector('canvas');
    const image = qrRoot.querySelector('img');
    const qrData = canvas?.toDataURL('image/png') || image?.src;
    if (!qrData) return this.showToast('ยังสร้าง QR Code ไม่สำเร็จ กรุณากดปุ่ม QR Code อีกครั้ง', 'warning');
    const printWindow = window.open('', '_blank', 'width=500,height=420');
    if (!printWindow) return this.showToast('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาตป๊อปอัปสำหรับเว็บไซต์นี้', 'warning');
    const model = [tool.brand, tool.model].filter(Boolean).join(' ');
    printWindow.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ป้ายเครื่องมือ ${this.escapeHtml(tool.asset_code)}</title><style>@page{size:60mm 40mm;margin:0}*{box-sizing:border-box}body{margin:0;width:60mm;height:40mm;font-family:Arial,Tahoma,sans-serif;color:#111}.label{width:60mm;height:40mm;padding:3mm;display:grid;grid-template-columns:1fr 24mm;gap:2mm;align-items:center}.code{font-size:15pt;font-weight:800;letter-spacing:.3px}.name{font-size:10pt;font-weight:700;margin-top:1mm}.meta{font-size:7pt;color:#444;margin-top:1mm;word-break:break-word}.qr{width:24mm;height:24mm;object-fit:contain}@media screen{body{margin:16px auto;box-shadow:0 0 0 1px #ddd}.label{background:white}}</style></head><body><main class="label"><div><div class="code">${this.escapeHtml(tool.asset_code)}</div><div class="name">${this.escapeHtml(tool.name)}</div><div class="meta">${this.escapeHtml(model || tool.serial_number || 'เครื่องมือช่าง')}</div>${tool.serial_number ? `<div class="meta">S/N: ${this.escapeHtml(tool.serial_number)}</div>` : ''}</div><img class="qr" alt="QR ${this.escapeHtml(tool.asset_code)}" src="${qrData}"></main><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),250))<\/script></body></html>`);
    printWindow.document.close();
    printWindow.focus();
  },

  openToolBulkCheckout() {
    const ids = [...(this.selectedToolIds || [])].filter(id => this.toolAssets.some(tool => Number(tool.id) === Number(id) && tool.status === 'available'));
    if (!ids.length) return this.showToast('เลือกเครื่องมือที่พร้อมใช้งานก่อน', 'warning');
    this.openToolEventForm('checkout_request', ids[0]);
    this.pendingToolEvent = { type: 'checkout_request', id: ids[0], bulk: true, ids };
    document.getElementById('tool-event-title').textContent = `เบิกเครื่องมือ ${ids.length} รายการ (อนุมัติอัตโนมัติ)`;
  },

  openToolEventForm(type, id) {
    const tool = this.toolAssets.find(item => Number(item.id) === Number(id));
    if (!tool) return this.showToast('ไม่พบเครื่องมือ', 'error');
    this.pendingToolEvent = { type, id: Number(id) };
    const titles = { checkout_request: 'เบิกเครื่องมือ (อนุมัติอัตโนมัติ)', approve: 'อนุมัติคำขอเบิก', reject: 'ปฏิเสธคำขอเบิก', return: 'บันทึกรับคืนเครื่องมือ', maintenance: 'เปิดงานซ่อมบำรุง', repair_complete: 'ปิดงานซ่อมบำรุง', damaged: 'แจ้งเครื่องมือชำรุด', lost: 'แจ้งเครื่องมือสูญหาย' };
    document.getElementById('tool-event-title').textContent = `${titles[type]} · ${tool.asset_code}`;
    const form = document.getElementById('tool-event-form');
    const actorLabel = type === 'checkout_request' ? 'ผู้เป็นพยาน' : type === 'approve' ? 'ผู้ดำเนินการอนุมัติ' : 'ผู้บันทึก / ผู้รับผิดชอบ';
    const commonActor = type === 'checkout_request'
      ? `<label class="text-xs font-semibold text-slate-700">${actorLabel} *<select name="actor" required class="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"><option value="">เลือกพยาน</option><option value="แม็ก">แม็ก</option><option value="เจแปน">เจแปน</option></select></label>`
      : `<label class="text-xs font-semibold text-slate-700">${actorLabel} *<input name="actor" required value="${this.escapeHtml(appSettings.getDefaultTechnician() || '')}" placeholder="ชื่อผู้บันทึก" class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"></label>`;
    let fields = commonActor;
    if (type === 'checkout_request') fields += `<label class="text-xs font-semibold text-slate-700">ผู้ขอเบิกเครื่องมือ *<input name="requested_by" required placeholder="ชื่อผู้ขอเบิก" class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"></label><label class="text-xs font-semibold text-slate-700">โครงการ / สถานที่ใช้งาน *<input name="project_name" required placeholder="ระบุโครงการหรือหน้างาน" class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"></label><label class="text-xs font-semibold text-slate-700">กำหนดคืน<input name="expected_return_at" type="date" class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"></label><div class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">คำเตือน: ควรแนบรูปที่มีวันเวลา (timestamp) เพื่อใช้ยืนยันและปกป้องสิทธิ์ของคุณ กรุณาถ่ายให้เห็นใบหน้าผู้เบิกและเครื่องมือในภาพเดียวกัน</div><div class="grid gap-2"><span class="text-xs font-semibold text-slate-700">รูปเครื่องมือก่อนเบิก *</span><div class="flex flex-wrap gap-2"><label class="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">เลือกจากเครื่อง<input name="checkout_photo" type="file" accept="image/*" onchange="app.selectToolPhoto(this)" class="hidden"></label><label class="cursor-pointer rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white">ถ่ายใหม่<input name="checkout_photo" type="file" accept="image/*" capture="environment" onchange="app.selectToolPhoto(this)" class="hidden"></label></div></div><label class="text-xs font-semibold text-slate-700">หมายเหตุ<textarea name="detail" rows="2" class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"></textarea></label>`;
    else if (type === 'approve') fields += `<p class="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">ผู้ขอเบิก: ${this.escapeHtml(tool.current_holder || '-')} · ${this.escapeHtml(tool.current_project || '-')}</p>`;
    else if (type === 'reject') fields += `<label class="text-xs font-semibold text-slate-700">เหตุผลที่ปฏิเสธ *<textarea name="detail" required rows="2" class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"></textarea></label>`;
    else if (type === 'return') fields += `<div class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">คำเตือน: ควรแนบรูปที่มีวันเวลา (timestamp) เพื่อใช้ยืนยันและปกป้องสิทธิ์ของคุณ กรุณาถ่ายให้เห็นใบหน้าผู้คืนและเครื่องมือในภาพเดียวกัน</div><div class="grid gap-2"><span class="text-xs font-semibold text-slate-700">รูปเครื่องมือตอนคืน *</span><div class="flex flex-wrap gap-2"><label class="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">เลือกจากเครื่อง<input name="checkout_photo" type="file" accept="image/*" onchange="app.selectToolPhoto(this)" class="hidden"></label><label class="cursor-pointer rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white">ถ่ายใหม่<input name="checkout_photo" type="file" accept="image/*" capture="environment" onchange="app.selectToolPhoto(this)" class="hidden"></label></div></div><label class="text-xs font-semibold text-slate-700">นำกลับเก็บที่<input name="location" value="${this.escapeHtml(tool.location || '')}" class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"></label><label class="text-xs font-semibold text-slate-700">สภาพหลังคืน / หมายเหตุ *<textarea name="detail" required rows="2" placeholder="สภาพปกติ หรือระบุสิ่งที่พบ" class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"></textarea></label>`;
    else if (type === 'repair_complete') fields += `<label class="text-xs font-semibold text-slate-700">รายละเอียดการซ่อม *<textarea name="detail" required rows="3" class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"></textarea></label><label class="flex items-center gap-2 text-xs text-rose-700"><input name="mark_damaged" type="checkbox" class="h-4 w-4 rounded border-slate-300"> ยังชำรุดหลังซ่อม</label>`;
    else fields += `<label class="text-xs font-semibold text-slate-700">รายละเอียด *<textarea name="detail" required rows="3" placeholder="ระบุอาการหรือรายละเอียด" class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"></textarea></label>`;
    fields += `<div class="mt-1 flex justify-end gap-2"><button type="button" onclick="app.closeToolEventForm()" class="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-600">ยกเลิก</button><button type="submit" class="rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-bold text-white">บันทึกกิจกรรม</button></div>`;
    form.innerHTML = fields;
    const modal = document.getElementById('tool-event-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  },

  closeToolEventForm() {
    const modal = document.getElementById('tool-event-modal');
    modal?.classList.add('hidden');
    modal?.classList.remove('flex');
  },

  async saveToolEvent(event) {
    event.preventDefault();
    if (!this.pendingToolEvent) return;
    const payload = Object.fromEntries(new FormData(event.currentTarget));
    payload.type = this.pendingToolEvent.type;
    payload.mark_damaged = Boolean(payload.mark_damaged);
    let checkoutPhotoFile = null;
    if (['checkout_request', 'return'].includes(payload.type)) {
      checkoutPhotoFile = [...event.currentTarget.querySelectorAll('[name="checkout_photo"]')].map(input => input.files?.[0]).find(Boolean);
      if (!checkoutPhotoFile) return this.showToast(payload.type === 'return' ? 'กรุณาถ่ายรูปเครื่องมือก่อนบันทึกคืน' : 'กรุณาถ่ายรูปเครื่องมือก่อนเบิก', 'error');
      if (!this.pendingToolEvent.bulk) try {
        const tool = this.toolAssets.find(item => Number(item.id) === this.pendingToolEvent.id);
        payload.photo = await this.readTimestampedToolPhoto(checkoutPhotoFile, tool);
      }
      catch { return this.showToast('อ่านรูปถ่ายไม่สำเร็จ กรุณาลองใหม่', 'error'); }
    }
    if (payload.type === 'checkout_request' && String(payload.requested_by || '').trim().toLocaleLowerCase() === String(payload.actor || '').trim().toLocaleLowerCase()) {
      this.showToast('ผู้ขอเบิกและผู้เป็นพยานต้องเป็นคนละคน', 'error');
      return;
    }
    if (this.pendingToolEvent.bulk) {
      await this.saveToolBulkCheckout(payload, checkoutPhotoFile);
      return;
    }
    try {
      if (this.isMockMode) {
        const tool = this.toolAssets.find(item => Number(item.id) === this.pendingToolEvent.id);
        const transitions = { checkout_request: ['available', 'borrowed'], approve: ['pending_approval', 'borrowed'], reject: ['pending_approval', 'available'], return: ['borrowed', 'available'], maintenance: [['available', 'damaged'], 'maintenance'], repair_complete: ['maintenance', payload.mark_damaged ? 'damaged' : 'available'], damaged: [['available', 'borrowed'], 'damaged'], lost: [['available', 'borrowed'], 'lost'] };
        const [from, to] = transitions[payload.type] || [];
        if (!tool || !(Array.isArray(from) ? from : [from]).includes(tool.status)) throw new Error('สถานะเครื่องมือเปลี่ยนไปแล้ว กรุณาโหลดข้อมูลใหม่');
        const now = new Date().toISOString();
        const previousProject = tool.current_project;
        tool.status = to;
        if (payload.type === 'checkout_request') Object.assign(tool, { current_holder: payload.requested_by, current_project: payload.project_name, expected_return_at: payload.expected_return_at || '' });
        if (['return', 'repair_complete', 'damaged', 'lost', 'reject'].includes(payload.type)) Object.assign(tool, { current_holder: '', current_project: '', ...(payload.type === 'return' || payload.type === 'reject' || payload.type === 'damaged' || payload.type === 'lost' ? { expected_return_at: '', location: payload.location || tool.location } : {}) });
        if (payload.type === 'damaged' || payload.type === 'lost') tool.expected_return_at = '';
        if (['return', 'repair_complete'].includes(payload.type)) tool.condition_note = payload.detail || tool.condition_note;
        tool.updated_at = now;
        const event = { id: Date.now(), tool_id: tool.id, event_type: payload.type, title: ({ checkout_request: 'เบิกเครื่องมือ (อนุมัติอัตโนมัติ)', approve: 'อนุมัติการเบิก', reject: 'ปฏิเสธคำขอเบิก', return: 'รับคืนเข้าคลัง', maintenance: 'ส่งซ่อมบำรุง', repair_complete: 'ปิดงานซ่อม', damaged: 'บันทึกชำรุด', lost: 'บันทึกสูญหาย' })[payload.type], actor: payload.actor, requested_by: payload.requested_by || '', project_name: payload.project_name || previousProject || '', detail: payload.detail || '', photo: payload.photo || '', created_at: now };
        this.toolEvents.push(event);
        localStorage.setItem('solartrack_tool_assets', JSON.stringify(this.toolAssets));
        localStorage.setItem('solartrack_tool_events', JSON.stringify(this.toolEvents));
      } else await this.requestJson(`/api/tools/${this.pendingToolEvent.id}/events`, { method: 'POST', body: payload });
      const toolId = this.pendingToolEvent.id;
      const type = this.pendingToolEvent.type;
      this.pendingToolEvent = null;
      this.closeToolEventForm();
      await this.loadEquipmentData();
      if (this.currentView === 'equipment') await this.openToolDetail(toolId);
      this.showToast(({ checkout_request: 'เบิกเครื่องมือและอนุมัติอัตโนมัติแล้ว', approve: 'อนุมัติคำขอเบิกแล้ว', reject: 'ปฏิเสธคำขอเบิกแล้ว', return: 'บันทึกรับคืนเครื่องมือแล้ว', maintenance: 'เปิดงานซ่อมแล้ว', repair_complete: 'ปิดงานซ่อมแล้ว', damaged: 'บันทึกสถานะชำรุดแล้ว', lost: 'บันทึกสถานะสูญหายแล้ว' })[type], 'success');
    } catch (error) {
      this.showToast(`บันทึกกิจกรรมไม่สำเร็จ: ${error.message}`, 'error');
    }
  },

  async saveToolBulkCheckout(payload, file) {
    const ids = this.pendingToolEvent?.ids || [];
    let completed = 0;
    let failure = null;
    for (const id of ids) {
      const tool = this.toolAssets.find(item => Number(item.id) === Number(id));
      if (!tool || tool.status !== 'available') { failure = new Error(`${tool?.asset_code || id} ไม่พร้อมให้เบิกแล้ว`); break; }
      try {
        const itemPayload = { ...payload, photo: await this.readTimestampedToolPhoto(file, tool) };
        if (this.isMockMode) {
          const now = new Date().toISOString();
          Object.assign(tool, { status: 'borrowed', current_holder: itemPayload.requested_by, current_project: itemPayload.project_name, expected_return_at: itemPayload.expected_return_at || '', updated_at: now });
          this.toolEvents.push({ id: Date.now() + completed, tool_id: tool.id, event_type: 'checkout_request', title: 'เบิกเครื่องมือ (อนุมัติอัตโนมัติ)', actor: itemPayload.actor, requested_by: itemPayload.requested_by, project_name: itemPayload.project_name, detail: itemPayload.detail || '', photo: itemPayload.photo, created_at: now });
          localStorage.setItem('solartrack_tool_assets', JSON.stringify(this.toolAssets));
          localStorage.setItem('solartrack_tool_events', JSON.stringify(this.toolEvents));
        } else await this.requestJson(`/api/tools/${encodeURIComponent(id)}/events`, { method: 'POST', body: itemPayload });
        completed += 1;
      } catch (error) { failure = error; break; }
    }
    const firstId = ids[0];
    this.pendingToolEvent = null;
    this.closeToolEventForm();
    if (!failure) {
      this.toolSelectionMode = false;
      this.selectedToolIds = new Set();
    } else this.selectedToolIds = new Set(ids.slice(completed).filter(id => this.toolAssets.some(tool => Number(tool.id) === Number(id) && tool.status === 'available')));
    await this.loadEquipmentData();
    if (firstId && completed > 0 && this.currentView === 'equipment') await this.openToolDetail(firstId);
    if (failure) this.showToast(`เบิกสำเร็จ ${completed}/${ids.length} รายการ: ${failure.message}`, completed ? 'warning' : 'error');
    else this.showToast(`เบิกเครื่องมือและอนุมัติอัตโนมัติแล้ว ${completed} รายการ`, 'success');
  },

  readTimestampedToolPhoto(file, tool) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('อ่านไฟล์ไม่ได้'));
      reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error('รูปไม่ถูกต้อง'));
        image.onload = () => {
          const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(image.width * scale);
          canvas.height = Math.round(image.height * scale);
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const capturedAt = new Date();
          const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
          const timestamp = `${capturedAt.getDate()} ${months[capturedAt.getMonth()]} ${capturedAt.getFullYear()} ${[capturedAt.getHours(), capturedAt.getMinutes(), capturedAt.getSeconds()].map(value => String(value).padStart(2, '0')).join(':')}`;
          const modelName = [tool?.brand, tool?.model].filter(Boolean).join(' ') || tool?.name || '-';
          const lines = [timestamp, `ชื่อรุ่น: ${modelName}`];
          const fontSize = Math.max(18, Math.round(canvas.width * 0.055));
          const lineHeight = Math.round(fontSize * 1.24);
          const margin = Math.max(12, Math.round(fontSize * 0.55));
          context.font = `600 ${fontSize}px Arial, Tahoma, sans-serif`;
          context.textAlign = 'right';
          context.textBaseline = 'bottom';
          context.lineJoin = 'round';
          context.lineWidth = Math.max(3, Math.round(fontSize * 0.2));
          context.strokeStyle = 'rgba(0, 0, 0, 0.82)';
          context.fillStyle = '#fff';
          lines.forEach((line, index) => {
            const y = canvas.height - margin - (lines.length - 1 - index) * lineHeight;
            context.strokeText(line, canvas.width - margin, y, canvas.width - margin * 2);
            context.fillText(line, canvas.width - margin, y, canvas.width - margin * 2);
          });
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        image.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  },

  selectToolPhoto(input) {
    if (!input?.files?.length) return;
    input.form?.querySelectorAll('[name="checkout_photo"]').forEach(other => {
      if (other !== input) other.value = '';
    });
  },

  openToolStocktake() {
    if (!this.toolAssets?.length) return this.showToast('ยังไม่มีเครื่องมือให้ตรวจนับ', 'warning');
    const form = document.getElementById('tool-stocktake-form');
    const date = this.getLocalDateInputValue();
    form.innerHTML = `
      <label class="text-xs font-semibold text-slate-700">ชื่อรอบตรวจนับ<input name="round" required value="ตรวจนับ ${date}" class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"></label>
      <label class="text-xs font-semibold text-slate-700">ผู้ตรวจนับ *<input name="actor" required value="${this.escapeHtml(appSettings.getDefaultTechnician() || '')}" placeholder="ชื่อผู้ตรวจนับ" class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"></label>
      <div class="max-h-[48vh] space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-2">${this.toolAssets.map(tool => `<div class="grid grid-cols-[auto_minmax(0,1fr)_minmax(100px,1fr)] items-center gap-2 rounded-lg bg-slate-50 p-2.5"><input type="checkbox" aria-label="พบ ${this.escapeHtml(tool.asset_code)} หรือไม่" data-stocktake-found="${Number(tool.id)}" class="h-4 w-4 rounded border-slate-300"><span class="min-w-0"><b class="block truncate text-xs text-slate-800">${this.escapeHtml(tool.asset_code)} · ${this.escapeHtml(tool.name)}</b><span class="text-[10px] text-slate-500">${this.escapeHtml(tool.current_project || tool.location || '-')} · ${this.toolStatusPill(tool.status)}</span></span><input type="text" data-stocktake-note="${Number(tool.id)}" placeholder="สภาพ / หมายเหตุ" class="rounded-lg border border-slate-200 px-2 py-1.5 text-[11px]"></div>`).join('')}</div>
      <div class="flex justify-end gap-2"><button type="button" onclick="app.closeToolStocktake()" class="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-600">ยกเลิก</button><button type="submit" class="rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-bold text-white">บันทึกผลตรวจนับ</button></div>`;
    const modal = document.getElementById('tool-stocktake-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    this.refreshIcons();
  },

  closeToolStocktake() {
    const modal = document.getElementById('tool-stocktake-modal');
    modal?.classList.add('hidden');
    modal?.classList.remove('flex');
  },

  async saveToolStocktake(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const round = String(fields.get('round') || '').trim();
    const actor = String(fields.get('actor') || '').trim();
    const tools = this.toolAssets.map(tool => ({
      tool,
      found: Boolean(form.querySelector(`[data-stocktake-found="${Number(tool.id)}"]`)?.checked),
      note: form.querySelector(`[data-stocktake-note="${Number(tool.id)}"]`)?.value.trim() || ''
    }));
    try {
      for (const item of tools) {
        const detail = `${round} · ${item.found ? 'พบอุปกรณ์' : 'ไม่พบอุปกรณ์'}${item.note ? ` · ${item.note}` : ''}`;
        if (this.isMockMode) {
          this.toolEvents.push({ id: Date.now() + Math.floor(Math.random() * 1000), tool_id: item.tool.id, event_type: 'stocktake', title: 'ตรวจนับสต็อก', actor, project_name: round, detail, created_at: new Date().toISOString() });
        } else {
          await this.requestJson(`/api/tools/${encodeURIComponent(item.tool.id)}/events`, { method: 'POST', body: { type: 'stocktake', actor, project_name: round, detail } });
        }
      }
      if (this.isMockMode) localStorage.setItem('solartrack_tool_events', JSON.stringify(this.toolEvents));
      this.closeToolStocktake();
      await this.loadEquipmentData();
      this.showToast(`บันทึกผลตรวจนับ ${tools.length} รายการแล้ว`, 'success');
    } catch (error) {
      if (this.isMockMode) localStorage.setItem('solartrack_tool_events', JSON.stringify(this.toolEvents));
      this.showToast(`บันทึกผลตรวจนับไม่สำเร็จ: ${error.message}`, 'error');
    }
  }
});
