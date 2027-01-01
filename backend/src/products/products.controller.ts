import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@prisma/client';
import { randomUUID } from 'crypto';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { sniffImage } from '../common/util/image-type';
import { ProductsService } from './products.service';
import { ImageEnhanceService } from './image-enhance.service';
import { Roles } from '../common/decorators/roles.decorator';
import {
  AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import {
  AddStockDto,
  CreateProductDto,
  CreateSupplierDto,
  PaySupplierDto,
  ReturnStockDto,
  UpdateProductDto,
  UpdateSupplierDto,
  DeclarePurchaseDto,
} from './dto/product.dto';

/** Sirf itna jitna image save karne ke liye chahiye — @types/multer ki zarurat nahi. */
interface UploadedImage {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const UPLOAD_DIR = join(process.cwd(), 'uploads', 'products');
const MAX_BYTES = 4 * 1024 * 1024; // 4 MB

@Controller('products')
export class ProductsController {
  constructor(
    private svc: ProductsService,
    private enhancer: ImageEnhanceService,
  ) {}

  // ---- POS catalogue: sirf sell price, cost price bilkul nahi ----
  @Get('catalogue')
  catalogue() {
    return this.svc.catalogue();
  }

  @Get('suppliers')
  suppliers() {
    return this.svc.suppliers();
  }

  /**
   * Ek supplier ka poora khata — har khareed aur har adaigi, shuru se.
   *
   * Khareed khata (`purchase-khata`) ki listein `take` se mehdood hain, is
   * liye us se ek supplier ka poora hisaab nahi banaya ja sakta: purane
   * supplier ki chand lakeeren list se bahar reh jatin aur chalta hua baqaya
   * summary se mel na khata. Ye raasta un hadd-bandiyon ke baghair hai.
   */
  @Get('suppliers/:id/ledger')
  supplierLedger(@Param('id') id: string) {
    return this.svc.supplierLedger(id);
  }

  @Post('suppliers')
  createSupplier(@CurrentUser() user: AuthUser, @Body() dto: CreateSupplierDto) {
    return this.svc.createSupplier(user, dto);
  }

  @Patch('suppliers/:id')
  updateSupplier(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.svc.updateSupplier(user, id, dto);
  }

  /**
   * Product ki tasveer upload. File disk par jati hai aur URL wapas milta hai,
   * jise product form `imageUrl` mein bhej deta hai.
   */
  @Post('image')
  @UseInterceptors(FileInterceptor('file'))
  uploadImage(@UploadedFile() file?: UploadedImage) {
    if (!file) throw new BadRequestException('No image was uploaded.');
    if (file.size > MAX_BYTES) {
      throw new BadRequestException('Image must be smaller than 4 MB.');
    }

    /*
     * Qism file ke andar se pehchani jati hai, naam se nahi.
     *
     * Naam par bharosa karne se do nuqsan the: `.jfif` jaisi theek JPEG
     * tasveerein rad ho jati thin (Windows aur WhatsApp yehi naam dete hain),
     * aur koi bhi file `.png` naam rakh kar andar aa sakti thi.
     *
     * Extension bhi ab wahi lagta hai jo asal qism ka hai — is se browser ko
     * sahi `Content-Type` milta hai aur tasveer khulti hai, chahe file ka
     * naam kuch bhi raha ho.
     */
    const { kind, reason } = sniffImage(file.buffer);
    if (!kind) throw new BadRequestException(reason);

    if (!existsSync(UPLOAD_DIR)) mkdirSync(UPLOAD_DIR, { recursive: true });
    const filename = `${randomUUID()}${kind.ext}`;
    writeFileSync(join(UPLOAD_DIR, filename), file.buffer);
    return {
      url: `/uploads/products/${filename}`,
      // Screen isay dekh kar "AI se saaf karein" ka button dikhati hai —
      // server par chaabi na ho to wo button aata hi nahi
      canEnhance: this.enhancer.configured(),
    };
  }

  /**
   * Server par AI ki chaabi lagi hai ya nahi.
   *
   * Ye pehle sirf upload ke jawab mein aata tha. Us ki wajah se jo tasveer
   * pehle se product par lagi hoti, us par "AI se saaf karein" ka button
   * aata hi nahi tha — screen ko pata hi nahi chalta tha ke chaabi hai.
   * Ab screen khulte hi poochh leti hai.
   */
  @Get('image/config')
  imageConfig() {
    return { canEnhance: this.enhancer.configured() };
  }

  /**
   * Tasveer AI se saaf karwana — nayi banti hai, purani apni jagah rehti hai.
   *
   * Ye khud kuch nahi lagata: sirf nayi tasveer ka pata wapas deta hai.
   * Kaun si lagegi, wo faisla screen par banda dono dekh kar karta hai.
   * Wajah `image-enhance.service.ts` ke sar par likhi hai — model tasveer
   * saaf nahi karta, naye sire se banata hai, aur bori par likhi baat badal
   * sakta hai.
   */
  @Post('image/enhance')
  enhanceImage(@Body() body: { url?: string }) {
    const url = String(body?.url || '').trim();
    if (!url) throw new BadRequestException('Which picture should be cleaned up?');
    return this.enhancer.enhance(url);
  }

  // ---- khareed khata: har khareed + supplier ka hisaab ----
  @Get('purchase-khata')
  purchaseKhata() {
    return this.svc.purchaseKhata();
  }

  @Post('suppliers/:id/payments')
  paySupplier(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: PaySupplierDto,
  ) {
    return this.svc.paySupplier(user, id, dto);
  }

  /*
   * SUPPLIER KI ADAIGI MITANE KA RAASTA YAHAN SE HATA DIYA GAYA HAI.
   *
   * Kharcha ya adaigi mitane ka matlab hota hai "ye hui hi nahi thi". Magar
   * hui to thi: paisa daraz ya account se nikla, aur us din ka hisaab us par
   * bana. Mita dene se wo chup chaap ghayab ho jati hai aur baad mein us ka
   * koi nishan nahi milta — na golak mein, na bank ke khate mein.
   *
   * Ghalat likhi hui entry ULTI ENTRY se theek hoti hai: utni hi raqam ki
   * doosri entry, wajah ke sath. Hisaab wohi banta hai jo mitane se banta,
   * magar us par likha hua rehta hai ke hua kya tha.
   *
   * Yahan ek aur baat bhi hai: supplier ka baqaya isi adaigi se banta hai.
   * Mita dene par us ka denda chup chaap barh jata hai, aur agli dafa hisaab
   * milate waqt dono taraf ke hindse alag nikalte hain.
   */

  // ---- CEO purchase declarations ----
  @Get('purchases')
  reconciliation() {
    return this.svc.reconciliation();
  }

  @Roles(Role.CEO)
  @Post('purchases')
  declarePurchase(
    @CurrentUser() user: AuthUser,
    @Body() dto: DeclarePurchaseDto,
  ) {
    return this.svc.declarePurchase(user, dto);
  }

  @Get()
  findAll(
    @Query('search') search?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.svc.findAll({ search, includeInactive });
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.svc.findOne(id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateProductDto) {
    return this.svc.create(user, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.svc.update(user, id, dto);
  }

  @Post(':id/stock')
  addStock(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: AddStockDto,
  ) {
    return this.svc.addStock(user, id, dto);
  }

  /**
   * Maal supplier ko wapas — khareed mitane ki jagah.
   *
   * Ye wohi kaam karta hai jo pehle mitane se hota tha (maal, supplier ka
   * denda, aur paisa — teenon wapas), magar record apni jagah chhor kar.
   */
  @Roles(Role.CEO)
  @Post('stock/:id/returns')
  returnStock(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ReturnStockDto,
  ) {
    return this.svc.returnStockEntry(user, id, dto);
  }

  /*
   * ENTRY MITANE KA RAASTA YAHAN SE HATA DIYA GAYA HAI.
   *
   * Khareed ek waqia hai jo ho chuka: maal andar aaya, supplier ka denda
   * barha, paisa nikla. Mita dene se wo waqia ghayab ho jata hai aur stock
   * aur supplier ka baqaya chup chaap badal jate hain.
   *
   * (Product khud mit sakta hai — wo waqia nahi, dukaan ki fehrist ka ek
   * naam hai, aur wo Recycle Bin mein jata hai.)
   */

  /**
   * Product delete — CEO aur admin dono kar sakte hain, kyunke dukaan ka maal
   * rozana admin hi sambhalta hai.
   *
   * Product apni stock entries samet Recycle Bin mein jata hai, mit-ta nahi.
   * Bin sirf CEO ke paas hai, is liye ghalti se hatai hui cheez wapas laane ka
   * ikhtiyar bhi CEO hi ke paas rehta hai.
   */
  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.remove(user, id);
  }

  /*
   * MITANE KA RAASTA — SIRF CEO KE LIYE.
   *
   * Ye kaam pehle se code mein maujood tha magar koi darwaza us tak nahi jata
   * tha. Har ek Recycle Bin mein poora snapshot mehfooz karta hai, mirror
   * qatarein saath le jata hai, maal stock mein wapas daalta hai, aur audit
   * par likh deta hai ke kis ne mitaya — is liye ghalti wapas aa sakti hai.
   *
   * Admin ke liye band hai. Counter par rozana kaam admin karta hai, aur
   * mitane ka asar us se kahin aage jata hai.
   */

  @Delete('stock/:id')
  @Roles(Role.CEO)
  removeStockEntry(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.removeStockEntry(user, id);
  }

  @Delete('suppliers/payments/:id')
  @Roles(Role.CEO)
  removeSupplierPayment(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.removeSupplierPayment(user, id);
  }

  @Delete('purchases/:id')
  @Roles(Role.CEO)
  removeDeclaration(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.svc.removeDeclaration(user, id);
  }
}
