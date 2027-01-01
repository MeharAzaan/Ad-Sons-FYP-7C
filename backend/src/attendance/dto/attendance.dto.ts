import { AttendanceStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class MarkAttendanceDto {
  /**
   * Kis din ki haziri — "2026-12-02". Na bheji jaye to aaj ki.
   *
   * Guzra hua din bheja ja sakta hai (net na hone par baad mein lagana), magar
   * aane wala din nahi — us ki haziri ka koi matlab hi nahi.
   */
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) day?: string;

  @IsOptional()
  @IsIn([AttendanceStatus.PRESENT, AttendanceStatus.ABSENT, AttendanceStatus.LEAVE])
  status?: AttendanceStatus;

  /** Chhutti ki wajah — `LEAVE` par likhna lazmi hai */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) note?: string;
}
