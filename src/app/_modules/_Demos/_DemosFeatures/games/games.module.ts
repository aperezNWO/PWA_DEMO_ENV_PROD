import { ErrorHandler, NgModule    } from '@angular/core';
import { CommonModule              } from '@angular/common';
//import { SudokuComponent           } from './game-sudoku/game-sudoku.component';
//import { GameHanoi3dComponent      } from './game-hanoi3d/game-hanoi3d.component';
import { GameTetrisAIComponent     } from './game-tetris-ai/game-tetris-ai.component';
//import { GameTetrisComponent       } from './game-tetris/game-tetris.component';
//import { TicTacToeBoardAiComponent } from './tic-tac-toe-board-ai/tic-tac-toe-board-ai.component';
//import { RubikCubeComponent        } from '../../../_Features/games/rubik-cube/rubik-cube.component';
import { CustomErrorHandler        } from 'src/app/app.module';
import { SharedModule } from '../../../shared/shared.module';
@NgModule({
  declarations: [
    //SudokuComponent,
    //TicTacToeBoardAiComponent,
    //GameHanoi3dComponent,
    //GameTetrisComponent,
    GameTetrisAIComponent,
    //RubikCubeComponent,
  ],
  imports: [
    CommonModule,
    SharedModule,
  ],
  exports : [
    //SudokuComponent,
    //TicTacToeBoardAiComponent,
    //GameHanoi3dComponent,
    //GameTetrisComponent,
    GameTetrisAIComponent,
    //RubikCubeComponent,
  ],
  providers : [
            // Referenciamos la clase que definimos arriba
        { provide: ErrorHandler, useClass: CustomErrorHandler },
  ]
})
export class GamesModule {

}
