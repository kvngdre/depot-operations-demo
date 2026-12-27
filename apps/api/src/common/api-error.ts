import { HttpException, HttpStatus } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';

/** The body of an error the caller can act on. `code` is stable; `message` may be reworded. */
export class ApiErrorBody {
  @ApiProperty({ example: 'EMAIL_TAKEN' })
  code!: string;

  @ApiProperty()
  message!: string;
}

export class ApiError extends HttpException {
  constructor(status: HttpStatus, code: string, message: string) {
    super({ statusCode: status, code, message }, status);
  }
}

/** The request was valid, but breaks a business rule. */
export class RuleViolation extends ApiError {
  constructor(code: string, message: string) {
    super(HttpStatus.CONFLICT, code, message);
  }
}
