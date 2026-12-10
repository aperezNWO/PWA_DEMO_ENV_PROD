import { ErrorHandler, NgModule    } from '@angular/core';
import { CommonModule              } from '@angular/common';
import { SharedModule              } from 'src/app/_modules/shared/shared.module';
import { SudokuComponent           } from './game-sudoku/game-sudoku.component';
import { GameHanoi3dComponent      } from './game-hanoi3d/game-hanoi3d.component';
import { GameTetrisAIComponent     } from './game-tetris-ai/game-tetris-ai.component';
import { GameTetrisComponent       } from './game-tetris/game-tetris.component';
//import { TicTacToeBoardAiComponent } from './tic-tac-toe-board-ai/tic-tac-toe-board-ai.component';
import { RubikCubeComponent        } from './rubik-cube/rubik-cube.component';
import { CustomErrorHandler        } from 'src/app/app.module';
@NgModule({
  declarations: [
    SudokuComponent,
    //TicTacToeBoardAiComponent,
    GameHanoi3dComponent,
    GameTetrisComponent,
    GameTetrisAIComponent,
    RubikCubeComponent,
  ],
  imports: [
    CommonModule,
    SharedModule,
  ],
  exports : [
    SudokuComponent,
    //TicTacToeBoardAiComponent,
    GameHanoi3dComponent,
    GameTetrisComponent,
    GameTetrisAIComponent,
    RubikCubeComponent,
  ],
  providers : [
            // Referenciamos la clase que definimos arriba
        { provide: ErrorHandler, useClass: CustomErrorHandler },
  ]
})
export class GamesModule {

}
