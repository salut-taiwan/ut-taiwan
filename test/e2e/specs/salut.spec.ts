import { test, expect } from '../fixtures';
import { signIn, studentProfile, memberProfile } from '../support/apiStubs';

test.describe('SALUT operational contribution',()=>{
 test('the selected headline and four support areas are visible',async({page,api})=>{await api({me:studentProfile});await page.goto('/salut');await expect(page.getByRole('heading',{name:'Kontribusi Operasional SALUT Taiwan'})).toBeVisible();await expect(page.locator('.allocation-card')).toHaveCount(4);});
 test('existing application bookmarks open the new confirmation form',async({page,api})=>{await signIn(page);await api({me:studentProfile});await page.goto('/salut/apply');await expect(page.getByRole('heading',{name:'Konfirmasi Pembayaran',exact:true})).toBeVisible();await expect(page.getByLabel('NIM',{exact:true})).toHaveAttribute('readonly','');await expect(page.getByLabel('Foto bukti pembayaran')).toBeVisible();});
 test('both accounts are in the payment dialog, distinct from confirmation',async({page,api})=>{
   await signIn(page);
   await api({me:studentProfile});
   await page.goto('/salut');
   const paymentButton = page.getByRole('button',{name:'Lanjutkan Pembayaran',exact:true});
   await expect(paymentButton).toHaveAttribute('aria-busy','false');
   await paymentButton.click();
   const dialog = page.locator('#payment-dialog');
   await expect(dialog).toBeVisible();
   await expect(dialog.getByRole('region',{name:'Transfer dalam dolar Taiwan (NTD)'})).toContainText('700-00011311204391');
   const idr = dialog.getByRole('region',{name:'Transfer dalam rupiah (IDR)'});
   await expect(idr).toContainText('Mandiri');
   await expect(idr).toContainText('Rp952.000');
   await expect(idr).toContainText('1630015352878');
   await expect(page.locator('#confirmation-dialog')).not.toBeVisible();
 });
 test('a returning student is quoted the same NTD contribution',async({page,api})=>{await signIn(page);await api({me:{...studentProfile,current_semester:3}});await page.goto('/salut');await expect(page.getByRole('button',{name:'Lanjutkan Pembayaran',exact:true})).toHaveAttribute('aria-busy','false');await page.getByRole('button',{name:'Lanjutkan Pembayaran',exact:true}).click();await expect(page.locator('#payment-dialog')).toBeVisible();await expect(page.locator('#payment-dialog')).toContainText('NTD 1.700');});
 test('a pending confirmation cannot open another receipt form',async({page,api})=>{await signIn(page);await api({me:studentProfile,salutStatus:{effective_status:'pending',salut_status:'pending',is_member:false,is_pending:true}});await page.goto('/salut/apply');await expect(page.getByText(/sedang menunggu verifikasi bendahara/)).toBeVisible();await expect(page.locator('#confirmation-dialog')).not.toBeVisible();});
 test('an approved contribution is not requested again',async({page,api})=>{await signIn(page);await api({me:memberProfile,salutStatus:{effective_status:'approved',salut_status:'approved',is_member:true,is_pending:false}});await page.goto('/salut/apply');await expect(page.getByText(/Kontribusi Anda sudah terverifikasi/)).toBeVisible();await expect(page.locator('#confirmation-dialog')).not.toBeVisible();});
});
