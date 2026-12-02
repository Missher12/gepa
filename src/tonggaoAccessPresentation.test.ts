import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const settings = readFileSync(new URL('./pages/Settings.tsx', import.meta.url), 'utf8');
const api = readFileSync(new URL('./api.ts', import.meta.url), 'utf8');
const componentUrl = new URL('./components/TonggaoAccessSettings.tsx', import.meta.url);

describe('Tonggao access-control presentation', () => {
  it('mounts the settings module only for the current super administrator', () => {
    assert.match(settings, /value="tonggao_access"/);
    assert.match(settings, /activeTab === 'tonggao_access'/);
    assert.match(settings, /canControlTonggaoAccess/);
    assert.match(settings, /currentUserRole === 'super_admin'/);
  });

  it('provides typed client calls for configuration, events, logs, retry, and supplement', () => {
    assert.match(api, /export type TonggaoConfigurationStatus/);
    assert.match(api, /fetchTonggaoConfiguration/);
    assert.match(api, /saveTonggaoConfiguration/);
    assert.match(api, /fetchTonggaoEvents/);
    assert.match(api, /saveTonggaoEvent/);
    assert.match(api, /fetchTonggaoDeliveries/);
    assert.match(api, /retryTonggaoDeliveries/);
    assert.match(api, /supplementTonggaoDeliveries/);
  });

  it('renders safe, responsive controls without persisting provider secrets', () => {
    const component = readFileSync(componentUrl, 'utf8');
    assert.match(component, /门禁管理/);
    assert.match(component, /AppId/);
    assert.match(component, /AppSecret/);
    assert.match(component, /ProjectId/);
    assert.match(component, /赠票推送默认关闭/);
    assert.match(component, /手动补推/);
    assert.match(component, /重试选中/);
    assert.match(component, /md:hidden/);
    assert.match(component, /hidden md:block/);
    assert.match(component, /min-h-11/);
    assert.doesNotMatch(component, /localStorage|sessionStorage/);
    assert.doesNotMatch(component, /overflow-y-auto|max-h-|h-screen/);
  });

  it('keeps event action buttons equal across responsive breakpoints', () => {
    const component = readFileSync(componentUrl, 'utf8');
    assert.match(component, /data-tonggao-event-actions/);
    assert.match(component, /grid-cols-1[^"\n]*sm:max-w-sm[^"\n]*sm:grid-cols-2/);
    assert.match(component, /data-tonggao-supplement-action[^>]*className=\{cn\(settingsSecondaryButtonClass, 'w-full px-5 text-sm'\)\}/);
    assert.match(component, /data-tonggao-save-action[^>]*className=\{cn\(settingsPrimaryButtonClass, 'w-full px-5 text-sm'\)\}/);
    assert.doesNotMatch(component, /mt-4 flex flex-col[^"\n]*sm:flex-row sm:justify-end/);
  });

  it('keeps delivery descriptions separate from their independent switches', () => {
    const component = readFileSync(componentUrl, 'utf8');
    assert.match(component, /data-tonggao-delivery-options[^>]*grid-cols-1[^"\n]*sm:grid-cols-2[^"\n]*xl:grid-cols-1/);
    assert.match(component, /data-tonggao-delivery-switches[^>]*grid-cols-1[^"\n]*sm:grid-cols-2[^"\n]*xl:grid-cols-1/);
    assert.match(component, /data-tonggao-delivery-option/);
    assert.match(component, /data-tonggao-delivery-switch[^>]*role="switch"/);
    assert.match(component, /data-tonggao-ticket-switch[^>]*role="switch"/);
    assert.match(component, /aria-label=\{`活动人员自动推送\$\{draft\.deliveryEnabled \? '已开启' : '已关闭'\}`\}/);
    assert.match(component, /aria-label=\{`赠票人员推送\$\{draft\.ticketDeliveryEnabled \? '已开启' : '已关闭'\}`\}/);
    assert.equal((component.match(/'inline-flex h-7 w-12 shrink-0 items-center overflow-hidden rounded-full border p-0\.5 transition-colors focus:outline-none focus:ring-4'/g) || []).length, 2);
    assert.equal((component.match(/\? 'justify-end border-/g) || []).length, 2);
    assert.equal((component.match(/: 'justify-start border-/g) || []).length, 2);
    assert.equal((component.match(/data-tonggao-switch-knob/g) || []).length, 2);
    assert.equal((component.match(/data-tonggao-switch-knob[\s\S]{0,160}className="h-5\.5 w-5\.5 shrink-0 rounded-full bg-white shadow-sm"/g) || []).length, 2);
    assert.doesNotMatch(component, /absolute left-0\.5|translate-x-/);
    assert.doesNotMatch(component, /<button[^>]*role="switch"[^>]*>(?:(?!<\/button>)[\s\S])*活动人员自动推送(?:(?!<\/button>)[\s\S])*<\/button>/);
    assert.doesNotMatch(component, /<button[^>]*role="switch"[^>]*>(?:(?!<\/button>)[\s\S])*赠票人员推送(?:(?!<\/button>)[\s\S])*<\/button>/);
  });
});
