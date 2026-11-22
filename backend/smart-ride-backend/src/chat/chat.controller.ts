import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { ChatService } from './chat.service.js';
import { SendMessageDto } from './dto/send-message.dto.js';
import { CurrentUser } from '../common/decorators/index.js';

@ApiTags('Chat')
@ApiBearerAuth('access-token')
@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get('booking/:bookingId')
  @ApiOperation({
    summary: 'Lấy lịch sử tin nhắn & thông tin đối phương của booking',
  })
  @ApiResponse({ status: 200, description: 'Lấy tin nhắn thành công' })
  getMessages(
    @Param('bookingId', ParseIntPipe) bookingId: number,
    @CurrentUser('userId') userId: number,
  ) {
    return this.chatService.getMessages(bookingId, userId);
  }

  @Post('booking/:bookingId')
  @ApiOperation({
    summary: 'Gửi tin nhắn trong cuộc trò chuyện của booking',
  })
  @ApiResponse({ status: 201, description: 'Gửi tin nhắn thành công' })
  sendMessage(
    @Param('bookingId', ParseIntPipe) bookingId: number,
    @CurrentUser('userId') userId: number,
    @Body() dto: SendMessageDto,
  ) {
    return this.chatService.sendMessage(bookingId, userId, dto.content);
  }
}
